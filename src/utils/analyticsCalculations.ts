import { Profile, WorkEntry, MonthlyNorm, EmployeeSalary, Project } from '@/types/supabase';
import { parseISO, startOfMonth, endOfMonth, eachDayOfInterval, isWeekend, format } from 'date-fns';
import { isPublicHoliday } from '@/lib/utils';

// Pagalbinė funkcija darbo dienoms skaičiuoti
const calculateWorkingDays = (date: Date): number => {
  const days = eachDayOfInterval({
    start: startOfMonth(date),
    end: endOfMonth(date),
  });
  return days.filter(day => !isWeekend(day) && !isPublicHoliday(day)).length;
};

// Pagalbinė funkcija valandiniam tarifui gauti konkrečiai datai
const getHourlyRateForDate = (
  employeeId: string,
  date: Date,
  employeeSalaries: EmployeeSalary[]
): number | null => {
  const relevantSalaries = employeeSalaries
    .filter(s => s.user_id === employeeId && parseISO(s.effective_date) <= date)
    .sort((a, b) => {
      const dateComparison = parseISO(b.effective_date).getTime() - parseISO(a.effective_date).getTime();
      if (dateComparison !== 0) return dateComparison;
      return parseISO(b.updated_at).getTime() - parseISO(a.updated_at).getTime();
    });

  if (relevantSalaries.length > 0) {
    return relevantSalaries[0].hourly_rate;
  }

  // Jei nerandama tikslaus tarifo iki nurodytos datos, paimame naujausią tarifą
  const allEmployeeSalaries = employeeSalaries
    .filter(s => s.user_id === employeeId)
    .sort((a, b) => {
      const dateComparison = parseISO(b.effective_date).getTime() - parseISO(a.effective_date).getTime();
      if (dateComparison !== 0) return dateComparison;
      return parseISO(b.updated_at).getTime() - parseISO(a.updated_at).getTime();
    });

  if (allEmployeeSalaries.length > 0) {
    return allEmployeeSalaries[0].hourly_rate;
  }

  return null;
};

export interface EmployeeAnalyticsSummary {
  employee: Profile;
  totalHoursWorked: number;
  normalHours: number;
  overtimeHours: number;
  leaveDays: number;
  leaveHours: number;
  absenceDays: number;
  totalCost: number;
  costPerHour: number;
  hasUnspecifiedRate: boolean;
  projectsWorkedOn: { id: string; name: string }[];
}

export const calculateEmployeeAnalytics = (
  employees: Profile[],
  allWorkEntries: WorkEntry[], // Renamed to allWorkEntries to emphasize it's the full set for the month
  monthlyNorms: MonthlyNorm[],
  employeeSalaries: EmployeeSalary[],
  selectedMonth: Date,
  selectedProjectId: string | null,
  allProjects: Project[]
): EmployeeAnalyticsSummary[] => {
  const analyticsData: EmployeeAnalyticsSummary[] = [];
  const year = selectedMonth.getFullYear();
  const month = selectedMonth.getMonth() + 1; // Mėnesiai nuo 1 iki 12
  const monthStart = startOfMonth(selectedMonth);
  const monthEnd = endOfMonth(selectedMonth);

  employees.forEach(employee => {
    // Filter all work entries for this employee within the selected month
    const employeeAllMonthlyEntries = allWorkEntries.filter(entry =>
      entry.user_id === employee.id &&
      parseISO(entry.date) >= monthStart &&
      parseISO(entry.date) <= monthEnd
    );

    // If no entries for the employee in the month, skip
    if (employeeAllMonthlyEntries.length === 0) {
      return;
    }

    // --- Calculate employee's total monthly hours and costs (across all projects) ---
    let totalActualWorkedHoursForMonth = 0;
    let totalPaidLeaveHoursForMonth = 0;
    let totalAbsenceWorkingDaysForMonth = 0;
    let hasUnspecifiedRateForMonth = false;
    let employeeTotalLaborCostForMonth = 0;

    const monthlyNormEntry = monthlyNorms.find(
      norm => norm.company_id === employee.company_id && norm.year === year && norm.month === month
    );
    const baseMonthlyNormHours = monthlyNormEntry?.hours_norm || (calculateWorkingDays(selectedMonth) * 8);

    // Get the latest hourly rate for the employee for this month (e.g., as of month end)
    const representativeHourlyRate = getHourlyRateForDate(employee.id, monthEnd, employeeSalaries);
    if (representativeHourlyRate === null || representativeHourlyRate === 0) {
      hasUnspecifiedRateForMonth = true;
    }

    employeeAllMonthlyEntries.forEach(entry => {
      const entryDate = parseISO(entry.date);
      const isWorkingDay = !isWeekend(entryDate) && !isPublicHoliday(entryDate);

      if (entry.entry_type === 'hours' && entry.hours !== null && entry.hours > 0) {
        totalActualWorkedHoursForMonth += entry.hours;
      } else if (entry.entry_type === 'leave' && entry.paid_leave) {
        totalPaidLeaveHoursForMonth += 8; // Assuming 8 hours per paid leave day
        if (isWorkingDay) {
          totalAbsenceWorkingDaysForMonth++;
        }
      } else if (entry.entry_type === 'absence' || entry.entry_type === 'no_show') {
        if (isWorkingDay) {
          totalAbsenceWorkingDaysForMonth++;
        }
      }
    });

    const adjustedMonthlyNorm = Math.max(0, baseMonthlyNormHours - (totalAbsenceWorkingDaysForMonth * 8));
    const employeeTotalBillableHoursForMonth = totalActualWorkedHoursForMonth + totalPaidLeaveHoursForMonth;

    const employeeNormalHoursForMonth = Math.min(employeeTotalBillableHoursForMonth, adjustedMonthlyNorm);
    const employeeOvertimeHoursForMonth = Math.max(0, employeeTotalBillableHoursForMonth - adjustedMonthlyNorm);

    if (!hasUnspecifiedRateForMonth && representativeHourlyRate !== null) {
      employeeTotalLaborCostForMonth =
        (employeeNormalHoursForMonth * representativeHourlyRate) +
        (employeeOvertimeHoursForMonth * representativeHourlyRate * 1.5); // 1.5x for overtime
    } else {
      employeeTotalLaborCostForMonth = 0; // If rate is unspecified, cost is 0
    }

    // --- Determine values for the analytics summary based on selectedProjectId ---
    let summaryTotalHoursWorked = 0;
    let summaryNormalHours = 0;
    let summaryOvertimeHours = 0;
    let summaryLeaveDays = 0;
    let summaryLeaveHours = 0;
    let summaryAbsenceDays = 0;
    let summaryTotalCost = 0;
    let summaryHasUnspecifiedRate = hasUnspecifiedRateForMonth;
    const projectsWorkedOnMap = new Map<string, { id: string; name: string }>();

    if (selectedProjectId) {
      // If a specific project is selected, attribute hours and costs proportionally
      const hoursOnSelectedProjectInMonth = employeeAllMonthlyEntries
        .filter(entry => entry.project_id === selectedProjectId && entry.entry_type === 'hours' && entry.hours !== null)
        .reduce((sum, entry) => sum + entry.hours!, 0);

      if (totalActualWorkedHoursForMonth > 0) {
        const proportion = hoursOnSelectedProjectInMonth / totalActualWorkedHoursForMonth;
        summaryTotalHoursWorked = hoursOnSelectedProjectInMonth;
        summaryNormalHours = employeeNormalHoursForMonth * proportion;
        summaryOvertimeHours = employeeOvertimeHoursForMonth * proportion;
        summaryTotalCost = employeeTotalLaborCostForMonth * proportion;
      } else {
        // If no actual hours worked in the month, but a project is selected, then 0 for all
        summaryTotalHoursWorked = 0;
        summaryNormalHours = 0;
        summaryOvertimeHours = 0;
        summaryTotalCost = 0;
      }
      // Leave/Absence are not project-specific, so they are 0 when filtering by project
      summaryLeaveDays = 0;
      summaryLeaveHours = 0;
      summaryAbsenceDays = 0;

      // Add the selected project to projectsWorkedOn if hours were recorded for it
      if (hoursOnSelectedProjectInMonth > 0) {
        const project = allProjects.find(p => p.id === selectedProjectId);
        if (project) {
          projectsWorkedOnMap.set(project.id, { id: project.id, name: project.name });
        }
      }

    } else {
      // If no specific project is selected, use the employee's total monthly values
      summaryTotalHoursWorked = totalActualWorkedHoursForMonth;
      summaryNormalHours = employeeNormalHoursForMonth;
      summaryOvertimeHours = employeeOvertimeHoursForMonth;
      summaryLeaveDays = employeeAllMonthlyEntries.filter(entry => entry.entry_type === 'leave').length;
      summaryLeaveHours = summaryLeaveDays * 8; // Assuming 8 hours per leave day
      summaryAbsenceDays = employeeAllMonthlyEntries.filter(entry => entry.entry_type === 'absence').length;
      summaryTotalCost = employeeTotalLaborCostForMonth;

      // Collect all unique projects worked on by this employee in the month
      employeeAllMonthlyEntries.forEach(entry => {
        if (entry.project_id && entry.entry_type === 'hours' && entry.hours !== null && entry.hours > 0) {
          const project = allProjects.find(p => p.id === entry.project_id);
          if (project && !projectsWorkedOnMap.has(project.id)) {
            projectsWorkedOnMap.set(project.id, { id: project.id, name: project.name });
          }
        }
      });
    }

    // Only add to analyticsData if there are actual hours or leave/absence days in the filtered scope
    if (summaryTotalHoursWorked > 0 || summaryLeaveDays > 0 || summaryAbsenceDays > 0) {
      const costPerHour = summaryTotalHoursWorked > 0 ? summaryTotalCost / summaryTotalHoursWorked : 0;

      analyticsData.push({
        employee,
        totalHoursWorked: summaryTotalHoursWorked,
        normalHours: summaryNormalHours,
        overtimeHours: summaryOvertimeHours,
        leaveDays: summaryLeaveDays,
        leaveHours: summaryLeaveHours,
        absenceDays: summaryAbsenceDays,
        totalCost: summaryTotalCost,
        costPerHour,
        hasUnspecifiedRate: summaryHasUnspecifiedRate,
        projectsWorkedOn: Array.from(projectsWorkedOnMap.values()),
      });
    }
  });

  return analyticsData;
};