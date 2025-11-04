import { Project as SupabaseProject, WorkEntry, EmployeeSalary, Profile, ProjectExpense, ProjectInvoice, MonthlyNorm } from '@/types/supabase';
import { parseISO, differenceInDays, format, startOfMonth, endOfMonth, eachDayOfInterval, isWeekend } from 'date-fns';
import { ProjectWithDetails } from '@/pages/ProjectManagement';
import { isPublicHoliday } from '@/lib/utils';

// Helper to calculate working days (copied from MonthlyNormsManagement)
const calculateWorkingDays = (date: Date): number => {
  const days = eachDayOfInterval({
    start: startOfMonth(date),
    end: endOfMonth(date),
  });
  return days.filter(day => !isWeekend(day) && !isPublicHoliday(day)).length;
};

// Helper to get base hourly rate for a specific user at a given date
export const getBaseHourlyRateForDate = ( // Renamed to clarify it's the base rate
  userId: string,
  date: Date,
  employeeSalaries: EmployeeSalary[]
): number => {
  const relevantSalaries = employeeSalaries
    .filter((s: EmployeeSalary) => s.user_id === userId && parseISO(s.effective_date) <= date)
    .sort((a: EmployeeSalary, b: EmployeeSalary) => {
      const dateComparison = parseISO(b.effective_date).getTime() - parseISO(a.effective_date).getTime();
      if (dateComparison !== 0) return dateComparison;
      return parseISO(b.updated_at).getTime() - parseISO(a.updated_at).getTime();
    });

  if (relevantSalaries.length > 0) {
    return relevantSalaries[0].hourly_rate;
  }

  const allEmployeeSalaries = employeeSalaries
    .filter(s => s.user_id === userId)
    .sort((a, b) => {
      const dateComparison = parseISO(b.effective_date).getTime() - parseISO(a.effective_date).getTime();
      if (dateComparison !== 0) return dateComparison;
      return parseISO(b.updated_at).getTime() - parseISO(a.updated_at).getTime();
    });

  if (allEmployeeSalaries.length > 0) {
    return allEmployeeSalaries[0].hourly_rate;
  }

  return 0;
};

export const calculateProjectDetails = (
  project: SupabaseProject,
  allWorkEntries: WorkEntry[],
  allProjectExpenses: ProjectExpense[],
  allProjectInvoices: ProjectInvoice[],
  allEmployeeSalaries: EmployeeSalary[],
  allEmployees: Profile[],
  allMonthlyNorms: MonthlyNorm[] // NEW: Pass all monthly norms
): ProjectWithDetails => {
  console.log(`calculateProjectDetails: Calculating for project: ${project.name} (ID: ${project.id})`);

  // --- Step 1: Calculate total monthly hours and base costs for each employee (needed for employee breakdown) ---
  const employeeMonthlyAggregates = new Map<string, Map<string, {
    actualWorkedHours: number; // Sum of actual hours worked
    paidLeaveHours: number;
    totalAbsenceWorkingDays: number; // Count of absence/leave/no_show days that are working days
    baseCostWorkedHours: number;
    baseCostPaidLeave: number;
    hoursOnThisProject: Map<string, number>; // Track hours per project for this employee in this month
  }>>();
  const uniqueEmployeeIdsInScope = new Set<string>();

  allWorkEntries.forEach(entry => {
    uniqueEmployeeIdsInScope.add(entry.user_id);
  });

  uniqueEmployeeIdsInScope.forEach(employeeId => {
    const employeeWorkEntries = allWorkEntries.filter(e => e.user_id === employeeId);

    const monthsInScope = [...new Set(employeeWorkEntries.map(e => format(parseISO(e.date), 'yyyy-MM')))];

    monthsInScope.forEach(monthKey => {
      const employeeEntriesInMonth = employeeWorkEntries.filter(e => format(parseISO(e.date), 'yyyy-MM') === monthKey);

      let actualWorkedHours = 0;
      let paidLeaveHours = 0;
      let totalAbsenceWorkingDays = 0;
      let baseCostWorkedHours = 0;
      let baseCostPaidLeave = 0;
      const hoursOnThisProject = new Map<string, number>();

      employeeEntriesInMonth.forEach(entry => {
        const baseHourlyRate = getBaseHourlyRateForDate(employeeId, parseISO(entry.date), allEmployeeSalaries);
        if (entry.entry_type === 'hours' && entry.hours !== null && entry.hours > 0) {
          actualWorkedHours += entry.hours;
          baseCostWorkedHours += entry.hours * baseHourlyRate;
          if (entry.project_id) {
            hoursOnThisProject.set(entry.project_id, (hoursOnThisProject.get(entry.project_id) || 0) + entry.hours);
          }
        } else if (entry.entry_type === 'leave' && entry.paid_leave) {
          paidLeaveHours += 8; // Assuming 8 hours per paid leave day
          baseCostPaidLeave += 8 * baseHourlyRate;
          const isWorkingDay = !isWeekend(parseISO(entry.date)) && !isPublicHoliday(parseISO(entry.date));
          if (isWorkingDay) {
            totalAbsenceWorkingDays++;
          }
        } else if (entry.entry_type === 'absence' || entry.entry_type === 'no_show') {
          const isWorkingDay = !isWeekend(parseISO(entry.date)) && !isPublicHoliday(parseISO(entry.date));
          if (isWorkingDay) {
            totalAbsenceWorkingDays++;
          }
        }
      });

      if (!employeeMonthlyAggregates.has(employeeId)) {
        employeeMonthlyAggregates.set(employeeId, new Map());
      }
      employeeMonthlyAggregates.get(employeeId)?.set(monthKey, {
        actualWorkedHours,
        paidLeaveHours,
        totalAbsenceWorkingDays,
        baseCostWorkedHours,
        baseCostPaidLeave,
        hoursOnThisProject,
      });
    });
  });

  // --- Step 2: Calculate project-specific labor cost for employee breakdown (still needed in frontend) ---
  const employees_data_map: { [key: string]: { id: string; first_name: string | null; last_name: string | null; hours: number; cost: number; } } = {};
  
  const projectSpecificWorkEntries = allWorkEntries.filter((entry: WorkEntry) => entry.project_id === project.id);

  projectSpecificWorkEntries.forEach((entry: WorkEntry) => {
    const employeeId = entry.user_id;
    const monthKey = format(parseISO(entry.date), 'yyyy-MM');
    const monthDate = parseISO(`${monthKey}-01`);

    const monthlyAgg = employeeMonthlyAggregates.get(employeeId)?.get(monthKey);

    if (monthlyAgg) {
      const monthlyNormEntry = allMonthlyNorms.find(
        norm => norm.company_id === project.company_id && norm.year === monthDate.getFullYear() && norm.month === (monthDate.getMonth() + 1)
      );
      const monthlyNormHours = monthlyNormEntry?.hours_norm || (calculateWorkingDays(monthDate) * 8);
      const adjustedMonthlyNorm = Math.max(0, monthlyNormHours - (monthlyAgg.totalAbsenceWorkingDays * 8));

      const normalWorkedHoursForEmployee = Math.min(monthlyAgg.actualWorkedHours, adjustedMonthlyNorm);
      const overtimeWorkedHoursForEmployee = Math.max(0, monthlyAgg.actualWorkedHours - adjustedMonthlyNorm);

      const baseHourlyRateForMonth = getBaseHourlyRateForDate(employeeId, monthDate, allEmployeeSalaries);

      // Calculate total labor cost for this employee in this month (including overtime premium and paid leave)
      const totalMonthlyLaborCostForEmployee =
        (normalWorkedHoursForEmployee * baseHourlyRateForMonth) + 
        (overtimeWorkedHoursForEmployee * baseHourlyRateForMonth * 1.5) + 
        monthlyAgg.baseCostPaidLeave;

      const hoursOnThisProjectInMonth = monthlyAgg.hoursOnThisProject.get(project.id) || 0;

      if (monthlyAgg.actualWorkedHours + monthlyAgg.paidLeaveHours > 0 && hoursOnThisProjectInMonth > 0) {
        // Distribute the total monthly labor cost (including overtime premium and paid leave)
        // proportionally to the actual worked hours on this specific project within the month.
        const proportionOfProjectHoursToTotalWorked = monthlyAgg.actualWorkedHours > 0 ? hoursOnThisProjectInMonth / monthlyAgg.actualWorkedHours : 0;
        const attributedCostForProjectHours = totalMonthlyLaborCostForEmployee * proportionOfProjectHoursToTotalWorked;
        
        // For employees_data breakdown
        if (!employees_data_map[employeeId]) {
          const employeeProfile = allEmployees.find((emp: Profile) => emp.id === employeeId);
          employees_data_map[employeeId] = {
            id: employeeId,
            first_name: employeeProfile?.first_name || null,
            last_name: employeeProfile?.last_name || null,
            hours: 0,
            cost: 0,
          };
        }
        employees_data_map[employeeId].hours += entry.hours || 0; // Only actual worked hours for breakdown
        employees_data_map[employeeId].cost += attributedCostForProjectHours;
      }
    }
  });

  // --- Other calculations (remain mostly the same) ---
  const actual_material_cost = allProjectExpenses
    .filter(expense => expense.project_id === project.id && expense.category === 'material')
    .reduce((sum, expense) => sum + expense.amount, 0);
  
  const actual_custom_cost = allProjectExpenses
    .filter(expense => expense.project_id === project.id && expense.category !== 'material')
    .reduce((sum, expense) => sum + expense.amount, 0);

  const actual_revenue = allProjectInvoices
    .filter(invoice => invoice.project_id === project.id)
    .reduce((sum, invoice) => sum + invoice.amount, 0);

  const actual_revenue_percentage = project.revenue > 0 ? (actual_revenue / project.revenue) * 100 : 0;

  // Use project.total_hours and project.total_labor_cost directly from the database
  const average_hourly_rate = project.total_hours > 0 ? project.total_labor_cost / project.total_hours : 0;

  const planned_hours = project.revenue > 0 && average_hourly_rate > 0 ? project.revenue / average_hourly_rate : 0;
  const actual_work_progress_percentage = planned_hours > 0 ? (project.total_labor_cost / (average_hourly_rate * planned_hours)) * 100 : 0;
  
  const startDateObj = parseISO(project.start_date);
  const endDateObj = parseISO(project.end_date);
  const today = new Date();

  const totalDaysDuration = differenceInDays(endDateObj, startDateObj);
  const daysPassed = differenceInDays(today, startDateObj);

  let time_progress_percentage = 0;
  let time_remaining_days = 0;

  if (totalDaysDuration > 0) {
    time_progress_percentage = (daysPassed / totalDaysDuration) * 100;
    time_remaining_days = differenceInDays(endDateObj, today);
  }
  time_progress_percentage = Math.max(0, Math.min(100, time_progress_percentage));

  const target_work_progress_by_today_percentage = time_progress_percentage;

  const allowed_expenses = project.revenue * (1 - project.desired_profit_margin / 100);
  const total_actual_expenses = project.total_labor_cost + actual_material_cost + actual_custom_cost; // Use project.total_labor_cost
  
  const current_profit = actual_revenue - total_actual_expenses;

  // For forecasting, use the project's total_hours and total_labor_cost to derive an effective average rate
  const effectiveProjectHourlyRate = project.total_hours > 0 ? project.total_labor_cost / project.total_hours : 0;

  const daysPassedForPace = Math.max(1, differenceInDays(today, startDateObj));
  const workPacePerDay = project.total_hours / daysPassedForPace; // Use project.total_hours for pace
  
  const forecastedRemainingWorkHours = workPacePerDay * Math.max(0, time_remaining_days);
  
  const forecastedRemainingLaborCost = forecastedRemainingWorkHours * effectiveProjectHourlyRate; // Use effectiveProjectHourlyRate for forecasting

  const forecasted_profit = actual_revenue - (total_actual_expenses + forecastedRemainingLaborCost);
  
  const profitability_percentage = actual_revenue > 0 ? (forecasted_profit / actual_revenue) * 100 : 0;

  const labor_budget_for_margin = allowed_expenses - (actual_material_cost + actual_custom_cost);
  const total_labor_hours_budget_for_margin = effectiveProjectHourlyRate > 0 ? Math.max(0, labor_budget_for_margin / effectiveProjectHourlyRate) : 0;

  let remaining_hours_to_profit_zero = 0;
  if (effectiveProjectHourlyRate > 0) {
    remaining_hours_to_profit_zero = (labor_budget_for_margin - project.total_labor_cost) / effectiveProjectHourlyRate; // Use project.total_labor_cost
  }
  remaining_hours_to_profit_zero = Math.max(0, remaining_hours_to_profit_zero);

  const remaining_hours_to_profit_zero_percentage = total_labor_hours_budget_for_margin > 0
    ? (remaining_hours_to_profit_zero / total_labor_hours_budget_for_margin) * 100
    : 0;
  const clamped_remaining_hours_to_profit_zero_percentage = Math.max(0, Math.min(100, remaining_hours_to_profit_zero_percentage));

  let overall_status = '';
  if (project.status === 'completed') {
    overall_status = 'Užbaigtas';
  } else if (project.status === 'cancelled') {
    overall_status = 'Atšauktas';
  } else if (project.status === 'on_hold') {
    overall_status = 'Sustabdytas';
  } else {
    if (current_profit <= 0) {
      overall_status = 'Nuostolingas (faktinis)';
    } else if (forecasted_profit <= 0) {
      overall_status = 'Prognozuojamas nuostolis';
    } else if (profitability_percentage >= project.desired_profit_margin) {
      overall_status = 'Pelningas, atitinka maržą';
    } else {
      overall_status = 'Pelningas, bet marža mažesnė';
    }
  }

  return {
    ...project,
    estimated_revenue: project.revenue,
    actual_revenue,
    actual_revenue_percentage: actual_revenue_percentage,
    total_hours: project.total_hours, // Directly use from DB
    labor_cost: project.total_labor_cost,  // Directly use from DB
    actual_material_cost,
    actual_custom_cost,
    total_actual_expenses,
    allowed_expenses,
    remaining_allowed_expenses: allowed_expenses - total_actual_expenses, 
    current_profit,
    forecasted_profit,
    profitability_percentage,
    planned_hours,
    actual_work_progress_percentage,
    target_work_progress_by_today_percentage,
    average_hourly_rate,
    remaining_hours_to_profit_zero,
    total_labor_hours_budget_for_margin,
    remaining_hours_to_profit_zero_percentage: clamped_remaining_hours_to_profit_zero_percentage,
    time_progress_percentage,
    time_remaining_days,
    overall_status,
    employees_data: Object.values(employees_data_map),
  };
};