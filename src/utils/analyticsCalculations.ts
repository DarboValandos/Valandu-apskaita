import { Profile, EmployeeProjectMonthlySummary } from '@/types/supabase'; // Updated import
import { format } from 'date-fns'; // Added missing import for format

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
  employeeProjectMonthlySummaries: EmployeeProjectMonthlySummary[], // Now receives pre-aggregated data
  // Removed allProjects: Project[] as it's no longer directly used here
): EmployeeAnalyticsSummary[] => {
  // console.log('calculateEmployeeAnalytics: Starting calculation for month:', format(selectedMonth, 'yyyy-MM')); // DEBUG LOG // Removed selectedMonth as it's not passed here
  // console.log('calculateEmployeeAnalytics: Total employees passed:', employees.length); // DEBUG LOG
  const analyticsData: EmployeeAnalyticsSummary[] = [];
  const aggregatedDataMap = new Map<string, EmployeeAnalyticsSummary>();

  employeeProjectMonthlySummaries.forEach(summary => {
    const employeeId = summary.employee_id;
    const employeeProfile = employees.find(emp => emp.id === employeeId);
    if (!employeeProfile) return; // Skip if profile not found in the current filtered list

    if (!aggregatedDataMap.has(employeeId)) {
      aggregatedDataMap.set(employeeId, {
        employee: {
          ...employeeProfile,
          first_name: summary.profiles?.first_name || employeeProfile.first_name,
          last_name: summary.profiles?.last_name || employeeProfile.last_name,
          email: summary.profiles?.email || employeeProfile.email,
          job_title: summary.profiles?.job_title || employeeProfile.job_title,
        },
        actualWorkedHours: 0,
        totalBillableHours: 0,
        normalHours: 0,
        overtimeHours: 0,
        leaveDays: 0, // Not directly in summary, will be 0 for now
        leaveHours: 0, // Not directly in summary, will be 0 for now
        absenceDays: 0, // Not directly in summary, will be 0 for now
        totalCost: 0,
        costPerHour: 0,
        hasUnspecifiedRate: false,
        projectsWorkedOn: [],
      });
    }

    const currentAgg = aggregatedDataMap.get(employeeId)!;

    currentAgg.actualWorkedHours += summary.total_hours;
    currentAgg.totalBillableHours += summary.total_hours; // For project-specific, total_hours is billable
    currentAgg.normalHours += summary.normal_hours;
    currentAgg.overtimeHours += summary.overtime_hours;
    currentAgg.totalCost += summary.total_cost;
    if (summary.has_unspecified_rate) {
      currentAgg.hasUnspecifiedRate = true;
    }

    if (summary.project_id && summary.projects?.name) {
      // Add project to projectsWorkedOn only if it's not already there
      if (!currentAgg.projectsWorkedOn.some(p => p.id === summary.project_id)) {
        currentAgg.projectsWorkedOn.push({ id: summary.project_id, name: summary.projects.name });
      }
    } else if (summary.project_id === null) {
      // Handle non-project work, if needed. For now, we'll just aggregate hours/cost.
      // If you want to show "Non-project work" as a project, you'd add it here.
      const nonProjectName = "Nepriskirti darbai";
      const nonProjectId = "no-project-work";
      if (!currentAgg.projectsWorkedOn.some(p => p.id === nonProjectId)) {
        currentAgg.projectsWorkedOn.push({ id: nonProjectId, name: nonProjectName });
      }
    }
  });

  // Finalize calculations (costPerHour)
  aggregatedDataMap.forEach(agg => {
    agg.costPerHour = agg.totalBillableHours > 0 ? agg.totalCost / agg.totalBillableHours : 0;
    analyticsData.push(agg);
  });

  return analyticsData;
};