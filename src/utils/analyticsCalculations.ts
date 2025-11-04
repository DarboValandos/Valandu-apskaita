import { Profile, WorkEntry, MonthlyNorm, EmployeeSalary, Project } from '@/types/supabase';
import { parseISO, startOfMonth, endOfMonth, eachDayOfInterval, isWeekend } from 'date-fns';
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
  projectsWorkedOn: { id: string; name: string }[]; // NEW: Pridėti dirbtų projektų sąrašą
}

export const calculateEmployeeAnalytics = (
  employees: Profile[],
  workEntries: WorkEntry[],
  monthlyNorms: MonthlyNorm[],
  employeeSalaries: EmployeeSalary[],
  selectedMonth: Date,
  selectedProjectId: string | null,
  allProjects: Project[] // NEW: Pridėti visų projektų sąrašą
): EmployeeAnalyticsSummary[] => {
  const analyticsData: EmployeeAnalyticsSummary[] = [];
  const year = selectedMonth.getFullYear();
  const month = selectedMonth.getMonth() + 1; // Mėnesiai nuo 1 iki 12
  const monthStart = startOfMonth(selectedMonth);
  const monthEnd = endOfMonth(selectedMonth);

  employees.forEach(employee => {
    let employeeWorkEntries = workEntries.filter(entry =>
      entry.user_id === employee.id &&
      parseISO(entry.date) >= monthStart &&
      parseISO(entry.date) <= monthEnd
    );

    if (selectedProjectId) {
      employeeWorkEntries = employeeWorkEntries.filter(entry => entry.project_id === selectedProjectId);
    }

    // Only proceed if there are any relevant work entries for this employee in the filtered scope
    if (employeeWorkEntries.length === 0) {
      return; // Skip this employee if no work entries match the filters
    }

    const specificMonthlyNorm = monthlyNorms.find(
      norm => norm.company_id === employee.company_id && norm.year === year && norm.month === month
    );

    const baseMonthlyNormHours = specificMonthlyNorm?.hours_norm || (calculateWorkingDays(selectedMonth) * 8);

    const leaveEntries = employeeWorkEntries.filter(entry => entry.entry_type === 'leave');
    const absenceEntries = employeeWorkEntries.filter(entry => entry.entry_type === 'absence');

    const leaveDays = leaveEntries.length;
    const absenceDays = absenceEntries.length;
    const leaveHours = leaveDays * 8; // Assuming 8 hours per leave day

    // Adjusted norm accounts for full days of leave/absence
    const adjustedMonthlyNorm = Math.max(0, baseMonthlyNormHours - ((leaveDays + absenceDays) * 8));

    let totalHoursWorked = 0;
    let totalCost = 0;
    let hasUnspecifiedRate = false;
    let accumulatedHoursForNorm = 0; // To track hours against the adjusted monthly norm for costing

    const sortedHoursEntries = employeeWorkEntries
      .filter(entry => entry.entry_type === 'hours' && entry.hours !== null && entry.hours > 0)
      .sort((a, b) => parseISO(a.date).getTime() - parseISO(b.date).getTime());

    sortedHoursEntries.forEach(entry => {
      const hourlyRate = getHourlyRateForDate(employee.id, parseISO(entry.date), employeeSalaries);
      const hoursToday = entry.hours!; // Get hours for the current entry

      totalHoursWorked += hoursToday; // Always add hours to totalHoursWorked

      if (hourlyRate === null) {
        hasUnspecifiedRate = true;
      } else {
        const regularHoursFromThisEntry = Math.min(hoursToday, Math.max(0, adjustedMonthlyNorm - accumulatedHoursForNorm));
        const overtimeHoursFromThisEntry = hoursToday - regularHoursFromThisEntry;

        totalCost += regularHoursFromThisEntry * hourlyRate;
        totalCost += overtimeHoursFromThisEntry * hourlyRate * 1.5; // 1.5x for overtime

        accumulatedHoursForNorm += hoursToday;
      }
    });

    // Add cost for paid leave days
    leaveEntries.forEach(entry => {
      if (entry.paid_leave) {
        const hourlyRate = getHourlyRateForDate(employee.id, parseISO(entry.date), employeeSalaries);
        if (hourlyRate === null) {
          hasUnspecifiedRate = true;
        } else {
          totalCost += 8 * hourlyRate; // Assuming 8 hours per paid leave day
        }
      }
    });

    const normalHours = Math.min(totalHoursWorked, adjustedMonthlyNorm);
    const overtimeHours = Math.max(0, totalHoursWorked - adjustedMonthlyNorm);
    const costPerHour = totalHoursWorked > 0 ? totalCost / totalHoursWorked : 0;

    // NEW: Collect unique projects worked on by this employee
    const projectsWorkedOnMap = new Map<string, { id: string; name: string }>();
    employeeWorkEntries.forEach(entry => {
      if (entry.project_id) {
        const project = allProjects.find(p => p.id === entry.project_id);
        if (project && !projectsWorkedOnMap.has(project.id)) {
          projectsWorkedOnMap.set(project.id, { id: project.id, name: project.name });
        }
      }
    });
    const projectsWorkedOn = Array.from(projectsWorkedOnMap.values());


    analyticsData.push({
      employee,
      totalHoursWorked,
      normalHours,
      overtimeHours,
      leaveDays,
      leaveHours,
      absenceDays,
      totalCost,
      costPerHour,
      hasUnspecifiedRate,
      projectsWorkedOn, // NEW: Pridėti dirbtų projektų sąrašą
    });
  });

  return analyticsData;
};