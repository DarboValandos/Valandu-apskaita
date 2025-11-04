import { Profile, WorkEntry, MonthlyNorm, EmployeeSalary, Project } from '@/types/supabase';
import { parseISO, startOfMonth, endOfMonth, eachDayOfInterval, isWeekend, format, isAfter } from 'date-fns';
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
  actualWorkedHours: number; // Tikrosios dirbtos valandos (tik 'hours' įrašai)
  totalBillableHours: number; // Bendras apmokamų valandų skaičius (dirbtos + apmokamos atostogos)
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
  allWorkEntries: WorkEntry[],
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

  console.log('calculateEmployeeAnalytics: Starting calculation for month:', format(selectedMonth, 'yyyy-MM')); // DEBUG LOG
  console.log('calculateEmployeeAnalytics: Total employees passed:', employees.length); // DEBUG LOG
  console.log('calculateEmployeeAnalytics: Total work entries passed:', allWorkEntries.length); // DEBUG LOG
  console.log('calculateEmployeeAnalytics: Selected Project ID:', selectedProjectId); // DEBUG LOG

  employees.forEach(employee => {
    console.log(`calculateEmployeeAnalytics: Processing employee: ${employee.first_name} ${employee.last_name} (ID: ${employee.id})`); // DEBUG LOG

    // The termination_date filter is now applied in EmployeeAnalytics.tsx, so it's less critical here,
    // but keeping it for robustness if this function is called directly.
    if (employee.termination_date) {
      const terminationDate = parseISO(employee.termination_date);
      if (isAfter(monthStart, terminationDate)) {
        console.log(`  Skipping employee ${employee.first_name} ${employee.last_name}: Selected month (${format(monthStart, 'yyyy-MM-dd')}) is after termination date (${format(terminationDate, 'yyyy-MM-dd')}).`);
        return;
      }
    }

    const employeeAllMonthlyEntries = allWorkEntries.filter(entry =>
      entry.user_id === employee.id &&
      parseISO(entry.date) >= monthStart &&
      parseISO(entry.date) <= monthEnd
    );

    console.log(`  Found ${employeeAllMonthlyEntries.length} entries for this employee in the selected month.`); // DEBUG LOG
    if (employeeAllMonthlyEntries.length > 0) {
      console.log('  Detailed employee entries for month:');
      employeeAllMonthlyEntries.forEach(entry => {
        console.log(`    Entry ID: ${entry.id}, Date: ${entry.date}, Type: ${entry.entry_type}, Hours: ${entry.hours}, Project ID: ${entry.project_id}, Description: ${entry.description}`);
      });
    }

    // --- Apskaičiuojame darbuotojo bendras mėnesio valandas ir išlaidas (visuose projektuose) ---
    let actualWorkedHoursOnlyForMonth = 0; // Tik 'hours' įrašai
    let totalPaidLeaveHoursForMonth = 0;
    let totalAbsenceWorkingDaysForMonth = 0;
    let hasUnspecifiedRateForMonth = false;
    let employeeTotalLaborCostForMonth = 0;

    const monthlyNormEntry = monthlyNorms.find(
      norm => norm.company_id === employee.company_id && norm.year === year && norm.month === month
    );
    const baseMonthlyNormHours = monthlyNormEntry?.hours_norm || (calculateWorkingDays(selectedMonth) * 8);

    const representativeHourlyRate = getHourlyRateForDate(employee.id, monthEnd, employeeSalaries);
    if (representativeHourlyRate === null || representativeHourlyRate === 0) {
      hasUnspecifiedRateForMonth = true;
      console.log(`  Employee ${employee.first_name} ${employee.last_name} has unspecified or zero hourly rate.`);
    } else {
      console.log(`  Employee ${employee.first_name} ${employee.last_name} representative hourly rate: ${representativeHourlyRate}`);
    }

    employeeAllMonthlyEntries.forEach(entry => {
      const entryDate = parseISO(entry.date);
      const isWorkingDay = !isWeekend(entryDate) && !isPublicHoliday(entryDate);

      if (entry.entry_type === 'hours' && entry.hours !== null && entry.hours > 0) {
        actualWorkedHoursOnlyForMonth += entry.hours;
        console.log(`    [HOURS CALC] Adding ${entry.hours} hours from entry on ${entry.date}. Current actualWorkedHoursOnlyForMonth: ${actualWorkedHoursOnlyForMonth}`);
      } else {
        console.log(`    [HOURS CALC] Skipping entry on ${entry.date} (Type: ${entry.entry_type}, Hours: ${entry.hours}).`);
      }
      
      if (entry.entry_type === 'leave' && entry.paid_leave) {
        totalPaidLeaveHoursForMonth += 8; // Darome prielaidą, kad 8 valandos per apmokamų atostogų dieną
        if (isWorkingDay) {
          totalAbsenceWorkingDaysForMonth++;
        }
        console.log(`    [LEAVE CALC] Adding 8 paid leave hours from entry on ${entry.date}. Current totalPaidLeaveHoursForMonth: ${totalPaidLeaveHoursForMonth}`);
      } else if (entry.entry_type === 'absence' || entry.entry_type === 'no_show') {
        if (isWorkingDay) {
          totalAbsenceWorkingDaysForMonth++;
        }
        console.log(`    [ABSENCE CALC] Adding 1 absence/no_show day from entry on ${entry.date}. Current totalAbsenceWorkingDaysForMonth: ${totalAbsenceWorkingDaysForMonth}`);
      }
    });

    console.log(`  Final actualWorkedHoursOnlyForMonth for employee: ${actualWorkedHoursOnlyForMonth}`);
    console.log(`  Final totalPaidLeaveHoursForMonth for employee: ${totalPaidLeaveHoursForMonth}`);
    console.log(`  Final totalAbsenceWorkingDaysForMonth for employee: ${totalAbsenceWorkingDaysForMonth}`);


    const adjustedMonthlyNorm = Math.max(0, baseMonthlyNormHours - (totalAbsenceWorkingDaysForMonth * 8));
    const employeeTotalBillableHoursForMonth = actualWorkedHoursOnlyForMonth + totalPaidLeaveHoursForMonth;

    const employeeNormalHoursForMonth = Math.min(employeeTotalBillableHoursForMonth, adjustedMonthlyNorm);
    const employeeOvertimeHoursForMonth = Math.max(0, employeeTotalBillableHoursForMonth - adjustedMonthlyNorm);

    console.log(`  Adjusted Monthly Norm: ${adjustedMonthlyNorm}`);
    console.log(`  Employee Total Billable Hours for Month: ${employeeTotalBillableHoursForMonth}`);
    console.log(`  Employee Normal Hours for Month: ${employeeNormalHoursForMonth}`);
    console.log(`  Employee Overtime Hours for Month: ${employeeOvertimeHoursForMonth}`);


    if (!hasUnspecifiedRateForMonth && representativeHourlyRate !== null) {
      employeeTotalLaborCostForMonth =
        (employeeNormalHoursForMonth * representativeHourlyRate) +
        (employeeOvertimeHoursForMonth * representativeHourlyRate * 1.5); // 1.5x už viršvalandžius
      console.log(`  Calculated employeeTotalLaborCostForMonth: ${employeeTotalLaborCostForMonth}`);
    } else {
      employeeTotalLaborCostForMonth = 0;
      console.log(`  EmployeeTotalLaborCostForMonth is 0 due to unspecified rate.`);
    }

    // --- Nustatome analitikos suvestinės vertes pagal selectedProjectId ---
    let summaryActualWorkedHours = 0;
    let summaryTotalBillableHours = 0;
    let summaryNormalHours = 0;
    let summaryOvertimeHours = 0;
    let summaryLeaveDays = 0;
    let summaryLeaveHours = 0;
    let summaryAbsenceDays = 0;
    let summaryTotalCost = 0;
    let summaryHasUnspecifiedRate = hasUnspecifiedRateForMonth;
    const projectsWorkedOnMap = new Map<string, { id: string; name: string }>();

    if (selectedProjectId) {
      console.log(`  [SUMMARY CALC] Selected Project ID is ${selectedProjectId}. Filtering hours for this project.`);
      // Jei pasirinktas konkretus projektas, valandos ir išlaidos priskiriamos proporcingai
      const hoursOnSelectedProjectInMonth = employeeAllMonthlyEntries
        .filter(entry => entry.project_id === selectedProjectId && entry.entry_type === 'hours' && entry.hours !== null)
        .reduce((sum, entry) => sum + entry.hours!, 0);

      // Paid leave is not directly tied to a project, so it's not included in project-specific billable hours
      // unless we have a mechanism to attribute it. For now, it's 0 for project-specific view.
      const paidLeaveHoursOnSelectedProject = 0; 

      const totalProjectSpecificBillableHours = hoursOnSelectedProjectInMonth + paidLeaveHoursOnSelectedProject;

      if (employeeTotalBillableHoursForMonth > 0) {
        const proportion = totalProjectSpecificBillableHours / employeeTotalBillableHoursForMonth;
        summaryActualWorkedHours = hoursOnSelectedProjectInMonth;
        summaryTotalBillableHours = totalProjectSpecificBillableHours;
        summaryNormalHours = employeeNormalHoursForMonth * proportion;
        summaryOvertimeHours = employeeOvertimeHoursForMonth * proportion;
        summaryTotalCost = employeeTotalLaborCostForMonth * proportion;
        console.log(`    Proportion for project: ${proportion}`);
        console.log(`    Summary Actual Worked Hours (Project): ${summaryActualWorkedHours}`);
        console.log(`    Summary Total Billable Hours (Project): ${summaryTotalBillableHours}`);
        console.log(`    Summary Total Cost (Project): ${summaryTotalCost}`);
      } else {
        summaryActualWorkedHours = 0;
        summaryTotalBillableHours = 0;
        summaryNormalHours = 0;
        summaryOvertimeHours = 0;
        summaryTotalCost = 0;
        console.log(`    No billable hours for employee in month, project summary is 0.`);
      }
      // Atostogos/ligos nėra susijusios su konkrečiu projektu, todėl jos yra 0, kai filtruojama pagal projektą
      summaryLeaveDays = 0;
      summaryLeaveHours = 0;
      summaryAbsenceDays = 0;

      if (totalProjectSpecificBillableHours > 0) {
        const project = allProjects.find(p => p.id === selectedProjectId);
        if (project) {
          projectsWorkedOnMap.set(project.id, { id: project.id, name: project.name });
        }
      }

    } else {
      console.log('  [SUMMARY CALC] No specific project selected. Using overall monthly values.'); // DEBUG LOG
      // Jei nepasirinktas konkretus projektas, naudojamos darbuotojo bendros mėnesio vertės
      summaryActualWorkedHours = actualWorkedHoursOnlyForMonth;
      summaryTotalBillableHours = employeeTotalBillableHoursForMonth;
      summaryNormalHours = employeeNormalHoursForMonth;
      summaryOvertimeHours = employeeOvertimeHoursForMonth;
      summaryLeaveDays = employeeAllMonthlyEntries.filter(entry => entry.entry_type === 'leave').length;
      summaryLeaveHours = summaryLeaveDays * 8;
      summaryAbsenceDays = employeeAllMonthlyEntries.filter(entry => entry.entry_type === 'absence').length;
      summaryTotalCost = employeeTotalLaborCostForMonth;
      console.log(`    Summary Actual Worked Hours (Overall): ${summaryActualWorkedHours}`);
      console.log(`    Summary Total Billable Hours (Overall): ${summaryTotalBillableHours}`);
      console.log(`    Summary Total Cost (Overall): ${summaryTotalCost}`);


      employeeAllMonthlyEntries.forEach(entry => {
        if (entry.project_id && entry.entry_type === 'hours' && entry.hours !== null && entry.hours > 0) {
          const project = allProjects.find(p => p.id === entry.project_id);
          if (project && !projectsWorkedOnMap.has(project.id)) {
            projectsWorkedOnMap.set(project.id, { id: project.id, name: project.name });
          }
        } else if (entry.project_id === null && entry.description && entry.entry_type === 'hours' && entry.hours !== null && entry.hours > 0) {
          // Handle entries with no project_id but a description
          const pseudoProjectId = `no-project-${entry.description}`;
          if (!projectsWorkedOnMap.has(pseudoProjectId)) {
            projectsWorkedOnMap.set(pseudoProjectId, { id: pseudoProjectId, name: entry.description });
          }
        }
      });
    }

    // Visada įtraukiame darbuotoją į analitikos duomenis, net jei nėra veiklos.
    // Valandos ir kaštai bus 0, jei nebuvo atitinkamų įrašų.
    const costPerHour = summaryTotalBillableHours > 0 ? summaryTotalCost / summaryTotalBillableHours : 0;

    analyticsData.push({
      employee,
      actualWorkedHours: summaryActualWorkedHours,
      totalBillableHours: summaryTotalBillableHours,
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
    console.log(`  Employee ${employee.first_name} ${employee.last_name} ADDED to analyticsData. Summary:`, {
      actualWorkedHours: summaryActualWorkedHours,
      totalBillableHours: summaryTotalBillableHours,
      normalHours: summaryNormalHours,
      overtimeHours: summaryOvertimeHours,
      leaveDays: summaryLeaveDays,
      absenceDays: summaryAbsenceDays,
      totalCost: summaryTotalCost,
    }); // DEBUG LOG
  });

  console.log('calculateEmployeeAnalytics: Finished calculation. Final analyticsData count:', analyticsData.length); // DEBUG LOG
  return analyticsData;
};