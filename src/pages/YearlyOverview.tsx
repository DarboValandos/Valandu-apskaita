import React, { useState, useMemo, useEffect } from 'react';
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from '@/components/ui/card';
import { useSupabase } from '@/components/SessionContextProvider';
import { Loader2, ChevronLeft, ChevronRight, Euro, TrendingUp, BarChart3, PieChart as PieChartIcon, Users, LayoutList, Clock } from 'lucide-react';
import { format, parseISO, startOfYear, endOfYear, eachMonthOfInterval, getMonth, isWithinInterval, startOfMonth, endOfMonth } from 'date-fns';
import { lt } from 'date-fns/locale';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { Project, WorkEntry, Profile, Company, MonthlyTotals } from '@/types/supabase';
import {
  ResponsiveContainer,
  BarChart,
  Bar,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  Legend,
  LineChart,
  Line,
  Cell,
  PieChart,
  Pie,
} from 'recharts';
import { Button } from '@/components/ui/button';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { showError, showSuccess } from '@/utils/toast';
import { Label } from '@/components/ui/label';


interface MonthlyFinancialData {
  month: string;
  date: Date; // Added to store the actual month date for comparison
  labor_cost: number;
  material_cost: number;
  other_cost: number;
  revenue: number;
  total_expenses: number;
  profit: number;
  normal_hours: number; // NEW: Normal hours for the month
  overtime_hours: number; // NEW: Overtime hours for the month
}

// Colors for the Pie Chart
const PIE_CHART_COLORS = ['#8884d8', '#82ca9d', '#ffc658']; // Labor, Material, Other
const HOURS_CHART_COLORS = {
  normal: '#22C55E', // Green
  overtime: '#F97316', // Orange
};

// NEW: Interface for the RPC return type
interface YearlyWorkSummary {
  total_hours: number;
  overtime: number;
  normal_hours: number; // Added normal_hours
}

// NEW: Interface for the monthly hours breakdown RPC return type
interface MonthlyHoursBreakdown {
  month_num: number;
  normal_hours: number;
  overtime_hours: number;
}

// NEW: Interface for the work_hours_summary query result
interface WorkHoursSummaryProjectBreakdown {
  project_id: string | null;
  total_hours: number;
  normal_hours: number;
  overtime_hours: number;
  project_name?: string; // Joined from projects table
}

const YearlyOverview: React.FC = () => {
  const { effectiveProfile, loading, supabase, effectiveCompanyId, adminViewingCompanyId, setAdminViewingCompanyId } = useSupabase();
  const [selectedYear, setSelectedYear] = useState(new Date().getFullYear());
  const [companies, setCompanies] = useState<Company[]>([]);
  const [loadingCompanies, setLoadingCompanies] = useState(true);
  const [selectedCompanyIdForOverview, setSelectedCompanyIdForOverview] = useState<string | null>(adminViewingCompanyId);
  const [selectedProjectIdForOverview, setSelectedProjectIdForOverview] = useState<string | null>(null); // State for selected project
  const queryClient = useQueryClient();

  // Effect to update local state if global adminViewingCompanyId changes externally
  useEffect(() => {
    setSelectedCompanyIdForOverview(adminViewingCompanyId);
  }, [adminViewingCompanyId]);

  // NEW: Effect to reset selectedProjectIdForOverview if it was 'no-project'
  useEffect(() => {
    if (selectedProjectIdForOverview === 'no-project') {
      setSelectedProjectIdForOverview(null); // Reset to 'All Projects'
    }
  }, [selectedProjectIdForOverview]);

  const canAccessYearlyOverview = effectiveProfile && (effectiveProfile.role === 'admin' || effectiveProfile.role === 'manager');

  const fetchCompanies = async () => {
    setLoadingCompanies(true);
    const { data, error } = await supabase
      .from('companies')
      .select('id, name, created_at, added_by_user_id, address, vat_code, company_code, workweek_type, daily_hours_norm, annual_leave_days_norm, work_hour_entry_mode') // ADDED: work_hour_entry_mode
      .order('name', { ascending: true });

    if (error) {
      console.error('Error fetching companies for yearly overview:', error);
      showError('Nepavyko įkelti įmonių sąrašo.');
    } else {
      setCompanies(data as Company[] || []);
    }
    setLoadingCompanies(false);
  };

  useEffect(() => {
    if (effectiveProfile?.role === 'admin') {
      fetchCompanies();
    } else {
      setLoadingCompanies(false);
    }
  }, [effectiveProfile?.role, supabase]);

  const companyIdToFilter = useMemo(() => {
    console.log("YearlyOverview: Calculating companyIdToFilter. effectiveProfile?.role:", effectiveProfile?.role, "adminViewingCompanyId:", adminViewingCompanyId, "effectiveCompanyId:", effectiveCompanyId);
    if (effectiveProfile?.role === 'admin') {
      return adminViewingCompanyId;
    }
    return effectiveCompanyId;
  }, [effectiveProfile?.role, adminViewingCompanyId, effectiveCompanyId]);

  const isQueryEnabled = useMemo(() => {
    const enabled = (() => {
      if (!effectiveProfile) return false;
      if (effectiveProfile.role === 'admin') {
        return true; // Admin is always enabled, can view all or selected
      }
      if (effectiveProfile.role === 'manager') {
        return !!companyIdToFilter; // Manager needs a specific company to filter by
      }
      return false;
    })();
    console.log("YearlyOverview: isQueryEnabled:", enabled, "based on effectiveProfile?.role:", effectiveProfile?.role, "and companyIdToFilter:", companyIdToFilter);
    return enabled;
  }, [effectiveProfile, companyIdToFilter]);

  const yearStart = useMemo(() => startOfYear(new Date(selectedYear, 0, 1)), [selectedYear]);
  const yearEnd = useMemo(() => endOfYear(new Date(selectedYear, 0, 1)), [selectedYear]);

  // NEW: Query for yearly work summary RPC
  const { data: yearlyWorkSummary = { total_hours: 0, overtime: 0, normal_hours: 0 }, isLoading: isLoadingYearlyWorkSummary } = useQuery<YearlyWorkSummary>({
    queryKey: ['yearlyWorkSummary', companyIdToFilter, selectedYear, selectedProjectIdForOverview],
    queryFn: async () => {
      if (!isQueryEnabled || !companyIdToFilter) return { total_hours: 0, overtime: 0, normal_hours: 0 };
      const { data, error } = await supabase.rpc('get_yearly_work_summary', {
        p_company_id: companyIdToFilter,
        p_year: selectedYear,
        p_project_id: selectedProjectIdForOverview, // Pass null for 'no-project'
      });
      if (error) {
        console.error('Error fetching yearly work summary:', error);
        throw error;
      }
      return data?.[0] || { total_hours: 0, overtime: 0, normal_hours: 0 }; // RPC returns an array, take the first element
    },
    enabled: isQueryEnabled && !!companyIdToFilter,
  });

  // NEW: Query for monthly hours breakdown RPC
  const { data: monthlyHoursBreakdown = [], isLoading: isLoadingMonthlyHoursBreakdown } = useQuery<MonthlyHoursBreakdown[]>({
    queryKey: ['monthlyHoursBreakdown', companyIdToFilter, selectedYear, selectedProjectIdForOverview],
    queryFn: async () => {
      if (!isQueryEnabled || !companyIdToFilter) return [];
      const { data, error } = await supabase.rpc('get_yearly_monthly_hours_breakdown', { // Changed to get_yearly_monthly_hours_breakdown
        p_company_id: companyIdToFilter,
        p_year: selectedYear,
        p_project_id: selectedProjectIdForOverview, // Pass null for 'no-project'
      });
      if (error) {
        console.error('Error fetching monthly hours breakdown:', error);
        throw error;
      }
      return data || [];
    },
    enabled: isQueryEnabled && !!companyIdToFilter,
  });

  const { data: allEmployees = [], isLoading: isLoadingEmployees } = useQuery<Profile[]>({
    queryKey: ['yearlyEmployees', companyIdToFilter, selectedYear],
    queryFn: async (): Promise<Profile[]> => {
      if (!isQueryEnabled) {
        console.log("YearlyOverview: Skipping allEmployees query because isQueryEnabled is false.");
        return [];
      }
      let query = supabase
        .from('profiles')
        .select('id, first_name, last_name, email, role, company_id, job_title, start_date, annual_leave_days, remaining_leave_days, individual_weekly_hours_norm, avatar_url, phone_number, created_at')
        .in('role', ['employee', 'manager'])
        .order('last_name', { ascending: true });

      if (companyIdToFilter) {
        console.log("YearlyOverview: Filtering allEmployees by company_id:", companyIdToFilter);
        query = query.eq('company_id', companyIdToFilter);
      } else if (effectiveProfile?.role === 'admin' && !companyIdToFilter) {
        console.log("YearlyOverview: Admin viewing all companies, no company_id filter applied to allEmployees.");
        // No company_id filter for admin viewing all companies
      } else {
        console.log("YearlyOverview: No companyIdToFilter for manager, or other condition. Returning empty for allEmployees.");
        return [];
      }
      
      const { data, error } = await query;
      if (error) {
        console.error('YearlyOverview: Error fetching allEmployees:', error);
        throw error;
      }
      console.log("YearlyOverview: Fetched allEmployees:", data.map(e => ({ id: e.id, name: `${e.first_name} ${e.last_name}`, company_id: e.company_id })));
      return data || [];
    },
    enabled: isQueryEnabled,
  });

  const employeeIdsInScope = useMemo(() => {
    const ids = (allEmployees || []).map(emp => emp.id);
    console.log("YearlyOverview: Employee IDs in scope (from allEmployees):", ids);
    return ids;
  }, [allEmployees]);

  // Removed noProjectWorkEntriesExist query and its usage

  const { data: allProjects = [], isLoading: isLoadingProjects } = useQuery<Project[]>({
    queryKey: ['yearlyProjects', companyIdToFilter, selectedYear],
    queryFn: async (): Promise<Project[]> => {
      if (!isQueryEnabled) {
        console.log("YearlyOverview: Skipping allProjects query because isQueryEnabled is false.");
        return [];
      }
      let query = supabase
        .from('projects')
        .select('id, name, company_id, description, client_name, created_at, start_date, end_date, status, progress_percentage, material_cost, other_cost, revenue, desired_profit_margin, total_hours, total_labor_cost')
        .lte('start_date', format(yearEnd, 'yyyy-MM-dd'))
        .gte('end_date', format(yearStart, 'yyyy-MM-dd'))
        .order('name', { ascending: true });

      if (companyIdToFilter) {
        console.log("YearlyOverview: Filtering allProjects by company_id:", companyIdToFilter);
        query = query.eq('company_id', companyIdToFilter);
      } else if (effectiveProfile?.role === 'admin' && !companyIdToFilter) {
        console.log("YearlyOverview: Admin viewing all companies, no company_id filter applied to allProjects.");
        // No company_id filter for admin viewing all companies
      } else {
        console.log("YearlyOverview: No companyIdToFilter for manager, or other condition. Returning empty for allProjects.");
        return [];
      }
      
      const { data, error } = await query;
      if (error) {
        console.error('YearlyOverview: Error fetching allProjects:', error);
        throw error;
      }
      let projectsResult = data || [];
      
      // Removed the logic to add the "no-project" option
      
      console.log("YearlyOverview: Fetched allProjects:", projectsResult.map(p => ({ id: p.id, name: p.name, company_id: p.company_id })));
      return projectsResult;
    },
    enabled: isQueryEnabled,
  });

  const projectIdsInScope = useMemo(() => {
    const ids = (allProjects || []).map(proj => proj.id);
    console.log("YearlyOverview: Project IDs in scope (from allProjects):", ids);
    return ids;
  }, [allProjects]);

  const { data: allWorkEntries = [], isLoading: isLoadingAllWorkEntries } = useQuery<WorkEntry[]>({
    queryKey: ['yearlyWorkEntries', companyIdToFilter, selectedYear, employeeIdsInScope, projectIdsInScope],
    queryFn: async (): Promise<WorkEntry[]> => {
      if (!isQueryEnabled || employeeIdsInScope.length === 0) {
        console.log("YearlyOverview: Skipping allWorkEntries query because isQueryEnabled is false or no employeeIdsInScope.");
        return [];
      }
      const { data, error } = await supabase
        .from('work_entries')
        .select('id, user_id, project_id, hours, date, entry_type, paid_leave, description, created_at, updated_at, created_by_user_id, approved, entry_mode_at_creation, start_time, end_time, break_time') // ADDED: entry_mode_at_creation, start_time, end_time, break_time
        .in('user_id', employeeIdsInScope)
        .gte('date', format(yearStart, 'yyyy-MM-dd'))
        .lte('date', format(yearEnd, 'yyyy-MM-dd'));
      if (error) {
        console.error('YearlyOverview: Error fetching allWorkEntries:', error);
        throw error;
      }
      console.log("YearlyOverview: Fetched allWorkEntries:", data.map(e => ({ id: e.id, userId: e.user_id, projectId: e.project_id, date: e.date, hours: e.hours })));
      return data || [];
    },
    enabled: isQueryEnabled && employeeIdsInScope.length > 0,
  });

  // Removed unused query for allEmployeeSalaries
  // Removed unused query for allProjectExpenses
  // Removed unused query for allProjectInvoices
  // Removed unused query for allMonthlyNorms

  // NEW: Fetch monthly_totals data for the entire year
  const { data: yearlyMonthlyTotals = [], isLoading: isLoadingYearlyMonthlyTotals } = useQuery<MonthlyTotals[]>({
    queryKey: ['yearlyMonthlyTotals', companyIdToFilter, selectedYear],
    queryFn: async (): Promise<MonthlyTotals[]> => {
      if (!isQueryEnabled || !companyIdToFilter) return [];

      const months = eachMonthOfInterval({ start: yearStart, end: yearEnd });
      const monthKeys = months.map(date => format(date, 'yyyy-MM'));

      const { data, error } = await supabase
        .from('monthly_totals')
        .select('*')
        .eq('company_id', companyIdToFilter)
        .in('month', monthKeys)
        .order('month', { ascending: true });

      if (error && error.code !== 'PGRST116') {
        console.error('YearlyOverview: Error fetching yearly monthly totals:', error);
        throw error;
      }
      return data || [];
    },
    enabled: isQueryEnabled && !!companyIdToFilter,
  });

  // NEW: Query for work_hours_summary project breakdown
  const { data: workHoursSummaryProjectBreakdown = [], isLoading: isLoadingWorkHoursSummaryProjectBreakdown } = useQuery<WorkHoursSummaryProjectBreakdown[]>({
    queryKey: ['workHoursSummaryProjectBreakdown', companyIdToFilter, selectedYear, effectiveProfile?.id],
    queryFn: async (): Promise<WorkHoursSummaryProjectBreakdown[]> => {
      if (!isQueryEnabled || !companyIdToFilter || !effectiveProfile?.id) return [];

      // The user's provided SQL for Dyad:
      const { data, error } = await supabase
        .from('work_hours_summary')
        .select(`
          project_id,
          total_hours,
          normal_hours,
          overtime_hours,
          projects(name)
        `)
        .eq('company_id', companyIdToFilter)
        .eq('employee_id', effectiveProfile.id) // Assuming the current user's breakdown is needed
        .eq('year', selectedYear)
        .order('project_id', { ascending: true }); // Order by project_id for consistency

      if (error) {
        console.error('Error fetching work hours summary project breakdown:', error);
        throw error;
      }

      // Flatten the projects object for easier use in charts
      return (data || []).map(item => ({
        project_id: item.project_id,
        total_hours: item.total_hours,
        normal_hours: item.normal_hours,
        overtime_hours: item.overtime_hours,
        project_name: item.projects?.[0]?.name || 'Nepriskirta', // Fixed: Access name from the first element of the array
      }));
    },
    enabled: isQueryEnabled && !!companyIdToFilter && !!effectiveProfile?.id && effectiveProfile.role === 'employee', // Only for employee viewing their own data
  });


  const isLoading = loading || isLoadingEmployees || isLoadingProjects || isLoadingAllWorkEntries || loadingCompanies || isLoadingYearlyWorkSummary || isLoadingMonthlyHoursBreakdown || isLoadingYearlyMonthlyTotals || isLoadingWorkHoursSummaryProjectBreakdown;

  const yearlyFinancialData = useMemo<MonthlyFinancialData[]>(() => {
    if (isLoading || !yearlyMonthlyTotals || !monthlyHoursBreakdown) return [];

    const months = eachMonthOfInterval({ start: yearStart, end: yearEnd });
    const dataMap: { [key: number]: MonthlyFinancialData } = {};

    months.forEach(monthDate => {
      const monthIndex = getMonth(monthDate); // 0-11
      const monthKey = format(monthDate, 'yyyy-MM');
      const monthlyTotal = yearlyMonthlyTotals.find(mt => mt.month === monthKey);
      const monthlyHours = monthlyHoursBreakdown.find(mhb => mhb.month_num === (monthIndex + 1));

      dataMap[monthIndex] = {
        month: format(monthDate, 'LLLL', { locale: lt }),
        date: monthDate,
        labor_cost: monthlyTotal?.total_labor_costs || 0,
        material_cost: monthlyTotal?.total_material_costs || 0,
        other_cost: monthlyTotal?.total_other_costs || 0,
        total_expenses: monthlyTotal?.total_expenses || 0,
        revenue: monthlyTotal?.total_revenue || 0,
        profit: monthlyTotal?.total_profit || 0,
        normal_hours: monthlyHours?.normal_hours || 0, // Correctly uses RPC result
        overtime_hours: monthlyHours?.overtime_hours || 0, // Correctly uses RPC result
      };
    });

    return Object.values(dataMap);
  }, [isLoading, yearlyMonthlyTotals, monthlyHoursBreakdown, yearStart, yearEnd]);

  // Calculate Yearly Cost Structure Data for Pie Chart
  const yearlyCostStructureData = useMemo(() => {
    if (isLoading || !yearlyFinancialData) return [];

    let totalLaborCost = 0;
    let totalMaterialCost = 0;
    let totalOtherCost = 0;

    yearlyFinancialData.forEach(monthData => {
      totalLaborCost += monthData.labor_cost;
      totalMaterialCost += monthData.material_cost;
      totalOtherCost += monthData.other_cost;
    });

    const data = [];
    if (totalLaborCost > 0) data.push({ name: 'Darbo kaštai', value: parseFloat(totalLaborCost.toFixed(2)) });
    if (totalMaterialCost > 0) data.push({ name: 'Medžiagų kaštai', value: parseFloat(totalMaterialCost.toFixed(2)) });
    if (totalOtherCost > 0) data.push({ name: 'Kiti kaštai', value: parseFloat(totalOtherCost.toFixed(2)) });

    return data;
  }, [isLoading, yearlyFinancialData]);

  // Calculate Project Count per Month
  const projectCountPerMonthData = useMemo(() => {
    if (isLoading || !allProjects || !allWorkEntries) return [];

    const monthlyCounts: { [key: number]: { month: string; project_count: number } } = {};
    const fullYearMonths = eachMonthOfInterval({ start: yearStart, end: yearEnd });

    fullYearMonths.forEach(monthDate => {
      const monthIndex = getMonth(monthDate);
      monthlyCounts[monthIndex] = {
        month: format(monthDate, 'LLLL', { locale: lt }),
        project_count: 0,
      };
    });

    // Removed "no-project" specific logic
    const projectsToCount = selectedProjectIdForOverview
      ? (allProjects as Project[]).filter(proj => proj.id === selectedProjectIdForOverview)
      : (allProjects as Project[]); // Now includes all projects if null

    console.log("YearlyOverview: Projects being counted for projectCountPerMonthData:", projectsToCount.map(p => ({id: p.id, name: p.name})));

    projectsToCount.forEach((project: Project) => {
      const projectStartDate = parseISO(project.start_date);
      const projectEndDate = parseISO(project.end_date);

      const relevantMonths = eachMonthOfInterval({
        start: projectStartDate > yearStart ? projectStartDate : yearStart,
        end: projectEndDate < yearEnd ? projectEndDate : yearEnd,
      });

      relevantMonths.forEach(monthDate => {
        const monthIndex = getMonth(monthDate);
        if (monthlyCounts[monthIndex]) {
          monthlyCounts[monthIndex].project_count++;
        }
      });
    });

    return Object.values(monthlyCounts);
  }, [isLoading, allProjects, allWorkEntries, yearStart, yearEnd, selectedYear, selectedProjectIdForOverview]);

  // Calculate Yearly Summary Statistics
  const yearlySummaryStats = useMemo(() => {
    if (isLoading || !yearlyFinancialData || !allProjects || !allWorkEntries || !allEmployees || !yearlyWorkSummary) {
      return {
        totalProjects: 0,
        totalExpenses: 0,
        totalRevenue: 0,
        totalProfit: 0,
        profitPercentage: 0,
        avgEmployeeCount: 0,
        avgHoursPerMonth: 0,
        totalNormalHours: 0,
        totalOvertimeHours: 0,
      };
    }

    // Aggregate all months in the yearlyFinancialData for the selected year
    const monthsToAggregate = yearlyFinancialData;

    let totalProjects = 0;
    if (selectedProjectIdForOverview) {
      // If a specific project is selected, count as 1 project if that project exists
      totalProjects = ((allProjects as Project[]).filter(p => p.id === selectedProjectIdForOverview).length > 0 ? 1 : 0);
    } else {
      // If "All Projects" is selected, count all actual projects
      totalProjects = (allProjects as Project[]).length;
    }

    const totalExpenses = monthsToAggregate.reduce((sum, monthData) => sum + monthData.total_expenses, 0);
    const totalRevenue = monthsToAggregate.reduce((sum, monthData) => sum + monthData.revenue, 0);
    const totalProfit = totalRevenue - totalExpenses;
    const profitPercentage = totalRevenue > 0 ? (totalProfit / totalRevenue) * 100 : 0;

    let totalMonthlyUniqueEmployees = 0;
    let totalYearlyHoursWorked = 0;

    monthsToAggregate.forEach((monthData: MonthlyFinancialData) => {
      const monthStart = startOfMonth(monthData.date);
      const monthEnd = endOfMonth(monthData.date);

      let workEntriesInMonth = (allWorkEntries as WorkEntry[])
        .filter(entry => isWithinInterval(parseISO(entry.date), { start: monthStart, end: monthEnd }));

      if (selectedProjectIdForOverview) {
        workEntriesInMonth = workEntriesInMonth.filter(entry => entry.project_id === selectedProjectIdForOverview);
      }

      const uniqueEmployeesInMonth = new Set(workEntriesInMonth.map(entry => entry.user_id)).size;
      totalMonthlyUniqueEmployees += uniqueEmployeesInMonth;

      totalYearlyHoursWorked += (monthData.normal_hours + monthData.overtime_hours); // Fixed: Sum normal_hours and overtime_hours
    });

    const numberOfMonthsForAverage = monthsToAggregate.length;
    const avgEmployeeCount = numberOfMonthsForAverage > 0 ? totalMonthlyUniqueEmployees / numberOfMonthsForAverage : 0;
    const avgHoursPerMonth = numberOfMonthsForAverage > 0 ? totalYearlyHoursWorked / numberOfMonthsForAverage : 0;

    return {
      totalProjects,
      totalExpenses: parseFloat(totalExpenses.toFixed(2)),
      totalRevenue: parseFloat(totalRevenue.toFixed(2)),
      totalProfit: parseFloat(totalProfit.toFixed(2)),
      profitPercentage: parseFloat(profitPercentage.toFixed(2)),
      avgEmployeeCount: parseFloat(avgEmployeeCount.toFixed(1)),
      avgHoursPerMonth: parseFloat(avgHoursPerMonth.toFixed(1)),
      totalNormalHours: parseFloat(yearlyWorkSummary.normal_hours.toFixed(1)), // Use RPC result
      totalOvertimeHours: parseFloat(yearlyWorkSummary.overtime.toFixed(1)), // Use RPC result
    };
  }, [isLoading, yearlyFinancialData, allProjects, allWorkEntries, allEmployees, selectedYear, selectedProjectIdForOverview, yearlyWorkSummary]);


  const handleYearChange = (direction: 'prev' | 'next') => {
    setSelectedYear(prevYear => (direction === 'prev' ? prevYear - 1 : prevYear + 1));
  };

  const selectedProjectName = useMemo(() => {
    return (allProjects as Project[]).find((p: Project) => p.id === selectedProjectIdForOverview)?.name || 'Visi objektai';
  }, [allProjects, selectedProjectIdForOverview]);

  // NEW: Mutation for recalculating project totals
  const recalculateProjectTotalsMutation = useMutation({
    mutationFn: async () => {
      const { error } = await supabase.rpc('recalculate_project_totals');
      if (error) throw error;
    },
    onSuccess: () => {
      showSuccess('Projektų totalai sėkmingai perskaičiuoti!');
      // Invalidate queries that depend on project data to trigger refetch and re-render
      queryClient.invalidateQueries({ queryKey: ['yearlyProjects'] });
      queryClient.invalidateQueries({ queryKey: ['yearlyWorkEntries'] });
      queryClient.invalidateQueries({ queryKey: ['yearlyWorkSummary'] }); // Invalidate new RPC query
      queryClient.invalidateQueries({ queryKey: ['monthlyHoursBreakdown'] }); // Invalidate new RPC query
      queryClient.invalidateQueries({ queryKey: ['yearlyMonthlyTotals'] }); // Invalidate new RPC query
      queryClient.invalidateQueries({ queryKey: ['workHoursSummaryProjectBreakdown'] }); // Invalidate new query
    },
    onError: (err) => {
      console.error('Klaida perskaičiuojant projektų totalus:', err);
      showError(err);
    },
  });

  // NEW: Realtime subscription for work_entries and monthly_norms
  useEffect(() => {
    if (!companyIdToFilter) return;

    const channel = supabase
      .channel(`yearly_overview_changes_${companyIdToFilter}`)
      .on(
        'postgres_changes',
        {
          event: '*',
          schema: 'public',
          table: 'work_entries',
          filter: `company_id=eq.${companyIdToFilter}` // Filter by company_id
        },
        (payload) => {
          console.log('Realtime: Work entry change received!', payload);
          queryClient.invalidateQueries({ queryKey: ['yearlyWorkSummary', companyIdToFilter, selectedYear, selectedProjectIdForOverview] });
          queryClient.invalidateQueries({ queryKey: ['monthlyHoursBreakdown', companyIdToFilter, selectedYear, selectedProjectIdForOverview] }); // Invalidate new RPC query
          queryClient.invalidateQueries({ queryKey: ['yearlyWorkEntries'] });
          queryClient.invalidateQueries({ queryKey: ['yearlyMonthlyTotals'] }); // Invalidate new RPC query
          queryClient.invalidateQueries({ queryKey: ['workHoursSummaryProjectBreakdown'] }); // Invalidate new query
        }
      )
      .on(
        'postgres_changes',
        {
          event: '*',
          schema: 'public',
          table: 'monthly_norms',
          filter: `company_id=eq.${companyIdToFilter}`
        },
        (payload) => {
          console.log('Realtime: Monthly norm change received!', payload);
          queryClient.invalidateQueries({ queryKey: ['yearlyWorkSummary', companyIdToFilter, selectedYear, selectedProjectIdForOverview] });
          queryClient.invalidateQueries({ queryKey: ['monthlyHoursBreakdown', companyIdToFilter, selectedYear, selectedProjectIdForOverview] }); // Invalidate new RPC query
          queryClient.invalidateQueries({ queryKey: ['yearlyFinancialData'] });
          queryClient.invalidateQueries({ queryKey: ['yearlyMonthlyTotals'] }); // Invalidate new RPC query
          queryClient.invalidateQueries({ queryKey: ['workHoursSummaryProjectBreakdown'] }); // Invalidate new query
        }
      )
      .on(
        'postgres_changes',
        {
          event: '*',
          schema: 'public',
          table: 'project_expenses',
          filter: `project_id.in.(${projectIdsInScope.join(',')})`
        },
        (payload) => {
          console.log('Realtime: Project expense change received!', payload);
          queryClient.invalidateQueries({ queryKey: ['yearlyFinancialData'] });
          queryClient.invalidateQueries({ queryKey: ['yearlyMonthlyTotals'] }); // Invalidate new RPC query
        }
      )
      .on(
        'postgres_changes',
        {
          event: '*',
          schema: 'public',
          table: 'project_invoices',
          filter: `project_id.in.(${projectIdsInScope.join(',')})`
        },
        (payload) => {
          console.log('Realtime: Project invoice change received!', payload);
          queryClient.invalidateQueries({ queryKey: ['yearlyFinancialData'] });
          queryClient.invalidateQueries({ queryKey: ['yearlyMonthlyTotals'] }); // Invalidate new RPC query
        }
      )
      .subscribe((status) => {
        console.log(`Realtime: Yearly overview channel status for ${companyIdToFilter}:`, status);
      });

    return () => {
      supabase.removeChannel(channel);
    };
  }, [companyIdToFilter, selectedYear, selectedProjectIdForOverview, employeeIdsInScope, projectIdsInScope, supabase, queryClient]);


  if (!canAccessYearlyOverview) {
    return (
      <div className="p-6 bg-white rounded-lg shadow-md">
        <h2 className="text-3xl font-bold text-gray-800 mb-6">Metų apžvalga</h2>
        <p className="text-red-500">Jūs neturite pakankamai teisių peržiūrėti šį puslapį.</p>
      </div>
    );
  }

  return (
    <div className="p-6 space-y-8 max-w-6xl mx-auto">
      <Card>
        <CardHeader>
          <div className="flex justify-between items-center">
            <CardTitle className="text-3xl font-bold text-gray-800">Metų apžvalga</CardTitle>
            <Button
              onClick={() => recalculateProjectTotalsMutation.mutate()}
              disabled={recalculateProjectTotalsMutation.isPending || isLoading}
            >
              {recalculateProjectTotalsMutation.isPending ? (
                <Loader2 className="mr-2 h-4 w-4 animate-spin" />
              ) : (
                'Perskaičiuoti totalus'
              )}
            </Button>
          </div>
          <CardDescription>
            Čia bus pateikiama išsami metinė įmonės veiklos apžvalga.
          </CardDescription>
        </CardHeader>
        <CardContent>
          <div className="flex items-center justify-between mb-6">
            <Button variant="outline" size="icon" onClick={() => handleYearChange('prev')} disabled={isLoading}>
              <ChevronLeft className="h-4 w-4" />
            </Button>
            <span className="text-xl font-semibold text-gray-800">
              {selectedYear}
            </span>
            <Button variant="outline" size="icon" onClick={() => handleYearChange('next')} disabled={isLoading}>
              <ChevronRight className="h-4 w-4" />
            </Button>
          </div>

          {effectiveProfile?.role === 'admin' && (
            <div className="mb-6">
              <Label htmlFor="company-select-overview" className="text-gray-700">Pasirinkite įmonę apžvalgai:</Label>
              <Select
                value={selectedCompanyIdForOverview || 'all'}
                onValueChange={(value) => {
                  const newSelectedId = value === 'all' ? null : value;
                  setSelectedCompanyIdForOverview(newSelectedId);
                  setAdminViewingCompanyId(newSelectedId); // Update global state
                  setSelectedProjectIdForOverview(null); // Reset project selection when company changes
                }}
                disabled={loadingCompanies}
              >
                <SelectTrigger id="company-select-overview" className="w-full mt-1">
                  <SelectValue placeholder="Visos įmonės" />
                </SelectTrigger>
                <SelectContent>
                  {companies.map((company) => (
                    <SelectItem key={company.id} value={company.id}>
                      {company.name}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
          )}

          {/* NEW: Project Filter */}
          {(effectiveProfile?.role === 'admin' || effectiveProfile?.role === 'manager') && (companyIdToFilter || selectedCompanyIdForOverview) && (
            <div className="mb-6">
              <Label htmlFor="project-select-overview" className="text-gray-700">Pasirinkite objektą apžvalgai:</Label>
              <Select
                value={selectedProjectIdForOverview || 'all'}
                onValueChange={(value) => setSelectedProjectIdForOverview(value === 'all' ? null : value)}
                disabled={isLoadingProjects}
              >
                <SelectTrigger id="project-select-overview" className="w-full mt-1">
                  <SelectValue placeholder="Visi projektai" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="all">Visi projektai</SelectItem> {/* Added 'Visi projektai' option */}
                  {(allProjects as Project[]).map((project: Project) => (
                    <SelectItem key={project.id} value={project.id}>
                      {project.name}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
          )}

          {isLoading ? (
            <div className="flex items-center justify-center min-h-[300px]">
              <Loader2 className="h-8 w-8 animate-spin text-blue-600 mr-2" />
              <p className="text-lg text-gray-600">Kraunama metinė informacija...</p>
            </div>
          ) : (
            <>
              {/* NEW: Yearly Summary Card */}
              <Card className="mb-8">
                <CardHeader>
                  <CardTitle className="text-2xl font-bold text-gray-800">
                    {selectedYear} metų suvestinė {selectedProjectIdForOverview ? `(Objektas: ${selectedProjectName})` : '(Visi objektai)'}
                  </CardTitle>
                </CardHeader>
                <CardContent className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
                  <div className="flex items-center space-x-3 p-4 bg-blue-50 rounded-lg">
                    <LayoutList className="h-6 w-6 text-blue-600" />
                    <div>
                      <p className="text-sm text-gray-600">Viso projektų:</p>
                      <p className="text-xl font-bold text-blue-800">{yearlySummaryStats.totalProjects}</p>
                    </div>
                  </div>
                  <div className="flex items-center space-x-3 p-4 bg-red-50 rounded-lg">
                    <Euro className="h-6 w-6 text-red-600" />
                    <div>
                      <p className="text-sm text-gray-600">Viso sąnaudų:</p>
                      <p className="text-xl font-bold text-red-800">{yearlySummaryStats.totalExpenses.toFixed(2)} €</p>
                    </div>
                  </div>
                  <div className="flex items-center space-x-3 p-4 bg-green-50 rounded-lg">
                    <TrendingUp className="h-6 w-6 text-green-600" />
                    <div>
                      <p className="text-sm text-gray-600">Viso aktuotų pajamų:</p>
                      <p className="text-xl font-bold text-green-800">{yearlySummaryStats.totalRevenue.toFixed(2)} €</p>
                    </div>
                  </div>
                  <div className="flex items-center space-x-3 p-4 bg-purple-50 rounded-lg">
                    <BarChart3 className="h-6 w-6 text-purple-600" />
                    <div>
                      <p className="text-sm text-gray-600">Viso pelno:</p>
                      <p className="text-xl font-bold text-purple-800">
                        {yearlySummaryStats.totalProfit.toFixed(2)} € ({yearlySummaryStats.profitPercentage.toFixed(1)}%)
                      </p>
                    </div>
                  </div>
                  <div className="flex items-center space-x-3 p-4 bg-yellow-50 rounded-lg">
                    <Users className="h-6 w-6 text-yellow-600" />
                    <div>
                      <p className="text-sm text-gray-600">Vid. darbuotojų skaičius:</p>
                      <p className="text-xl font-bold text-yellow-800">{yearlySummaryStats.avgEmployeeCount.toFixed(1)}</p>
                    </div>
                  </div>
                  <div className="flex items-center space-x-3 p-4 bg-indigo-50 rounded-lg">
                    <Clock className="h-6 w-6 text-indigo-600" />
                    <div>
                      <p className="text-sm text-gray-600">Vid. išdirbtų val. per mėn.:</p>
                      <p className="text-xl font-bold text-indigo-800">{yearlySummaryStats.avgHoursPerMonth.toFixed(1)}</p>
                    </div>
                  </div>
                  {/* NEW: Total Normal Hours */}
                  <div className="flex items-center space-x-3 p-4 bg-green-50 rounded-lg">
                    <Clock className="h-6 w-6 text-green-600" />
                    <div>
                      <p className="text-sm text-gray-600">Viso normalių valandų:</p>
                      <p className="text-xl font-bold text-green-800">{yearlySummaryStats.totalNormalHours.toFixed(1)}</p>
                    </div>
                  </div>
                  {/* NEW: Total Overtime Hours */}
                  <div className="flex items-center space-x-3 p-4 bg-orange-50 rounded-lg">
                    <Clock className="h-6 w-6 text-orange-600" />
                    <div>
                      <p className="text-sm text-gray-600">Viso viršvalandžių:</p>
                      <p className="text-xl font-bold text-orange-800">{yearlySummaryStats.totalOvertimeHours.toFixed(1)}</p>
                    </div>
                  </div>
                </CardContent>
              </Card>

              <Card className="mt-8">
                <CardHeader>
                  <CardTitle className="flex items-center">
                    <Euro className="h-6 w-6 mr-2" /> Metinės bendros išlaidos {selectedProjectIdForOverview ? `(Objektas: ${selectedProjectName})` : '(Visi objektai)'}
                  </CardTitle>
                  <CardDescription>
                    Bendros visų objektų/metų išlaidos (darbo jėga, medžiagos, kitos) per mėnesius.
                  </CardDescription>
                </CardHeader>
                <CardContent className="h-[400px]">
                  {yearlyFinancialData.length > 0 ? (
                    <ResponsiveContainer width="100%" height="100%">
                      <BarChart data={yearlyFinancialData} margin={{ top: 20, right: 30, left: 20, bottom: 5 }}>
                        <CartesianGrid strokeDasharray="3 3" />
                        <XAxis dataKey="month" />
                        <YAxis tickFormatter={(value: number) => `${value.toFixed(0)} €`} />
                        <Tooltip formatter={(value: number, name: string) => [`${value.toFixed(2)} €`, name]} />
                        <Legend />
                        <Bar dataKey="labor_cost" stackId="a" fill="#8884d8" name="Darbo kaštai" />
                        <Bar dataKey="material_cost" stackId="a" fill="#82ca9d" name="Medžiagų kaštai" />
                        <Bar dataKey="other_cost" stackId="a" fill="#ffc658" name="Kiti kaštai" />
                      </BarChart>
                    </ResponsiveContainer>
                  ) : (
                    <p className="text-gray-600 text-center py-4">Nėra išlaidų duomenų pasirinktiems metams.</p>
                  )}
                </CardContent>
              </Card>

              {/* NEW: Monthly Hours Breakdown Chart */}
              <Card className="mt-8">
                <CardHeader>
                  <CardTitle className="flex items-center">
                    <Clock className="h-6 w-6 mr-2" /> Mėnesinis valandų pasiskirstymas {selectedProjectIdForOverview ? `(Objektas: ${selectedProjectName})` : '(Visi objektai)'}
                  </CardTitle>
                  <CardDescription>
                    Normalių ir viršvalandžių valandų pasiskirstymas per mėnesius.
                  </CardDescription>
                </CardHeader>
                <CardContent className="h-[400px]">
                  {yearlyFinancialData.length > 0 ? (
                    <ResponsiveContainer width="100%" height="100%">
                      <BarChart data={yearlyFinancialData} margin={{ top: 20, right: 30, left: 20, bottom: 5 }}>
                        <CartesianGrid strokeDasharray="3 3" />
                        <XAxis dataKey="month" />
                        <YAxis tickFormatter={(value: number) => `${value.toFixed(0)} val.`} />
                        <Tooltip formatter={(value: number, name: string) => [`${value.toFixed(1)} val.`, name]} />
                        <Legend />
                        <Bar dataKey="normal_hours" stackId="b" fill={HOURS_CHART_COLORS.normal} name="Normalios valandos" />
                        <Bar dataKey="overtime_hours" stackId="b" fill={HOURS_CHART_COLORS.overtime} name="Viršvalandžiai" />
                      </BarChart>
                    </ResponsiveContainer>
                  ) : (
                    <p className="text-gray-600 text-center py-4">Nėra valandų pasiskirstymo duomenų pasirinktiems metams.</p>
                  )}
                </CardContent>
              </Card>

              <Card className="mt-8">
                <CardHeader>
                  <CardTitle className="flex items-center">
                    <TrendingUp className="h-6 w-6 mr-2" /> Metinis pelnas / nuostolis {selectedProjectIdForOverview ? `(Objektas: ${selectedProjectName})` : '(Visi objektai)'}
                  </CardTitle>
                  <CardDescription>
                    Pajamos ir sąnaudos per mėnesius, rodančios pelningumo pokyčius.
                  </CardDescription>
                </CardHeader>
                <CardContent className="h-[400px]">
                  {yearlyFinancialData.length > 0 ? (
                    <ResponsiveContainer width="100%" height="100%">
                      <LineChart data={yearlyFinancialData} margin={{ top: 20, right: 30, left: 20, bottom: 5 }}>
                        <CartesianGrid strokeDasharray="3 3" />
                        <XAxis dataKey="month" />
                        <YAxis tickFormatter={(value: number) => `${value.toFixed(0)} €`} />
                        <Tooltip formatter={(value: number, name: string) => [`${value.toFixed(2)} €`, name]} />
                        <Legend />
                        <Line type="monotone" dataKey="revenue" stroke="#22C55E" name="Aktuotos pajamos" />
                        <Line type="monotone" dataKey="total_expenses" stroke="#EF4444" name="Sąnaudos" />
                        <Line type="monotone" dataKey="profit" stroke="#3B82F6" name="Pelnas/Nuostolis" />
                      </LineChart>
                    </ResponsiveContainer>
                  ) : (
                    <p className="text-gray-600 text-center py-4">Nėra pelno/nuostolio duomenų pasirinktiems metams.</p>
                  )}
                </CardContent>
              </Card>

              {/* Labor Costs per Year Section */}
              <Card className="mt-8">
                <CardHeader>
                  <CardTitle className="flex items-center">
                    <Users className="h-6 w-6 mr-2" /> Darbo jėgos kaštai per metus {selectedProjectIdForOverview ? `(Objektas: ${selectedProjectName})` : '(Visi objektai)'}
                  </CardTitle>
                  <CardDescription>
                    Kaip per metus keitėsi darbuotojų kaštai.
                  </CardDescription>
                </CardHeader>
                <CardContent className="h-[400px]">
                  {yearlyFinancialData.length > 0 ? (
                    <ResponsiveContainer width="100%" height="100%">
                      <LineChart data={yearlyFinancialData} margin={{ top: 20, right: 30, left: 20, bottom: 5 }}>
                        <CartesianGrid strokeDasharray="3 3" />
                        <XAxis dataKey="month" />
                        <YAxis tickFormatter={(value: number) => `${value.toFixed(0)} €`} />
                        <Tooltip formatter={(value: number) => `${value.toFixed(2)} €`} />
                        <Legend />
                        <Line type="monotone" dataKey="labor_cost" stroke="#8884d8" name="Darbo jėgos kaštai" />
                      </LineChart>
                    </ResponsiveContainer>
                  ) : (
                    <p className="text-gray-600 text-center py-4">Nėra darbo jėgos kaštų duomenų pasirinktiems metams.</p>
                  )}
                </CardContent>
              </Card>

              {/* Project Count per Month Section */}
              <Card className="mt-8">
                <CardHeader>
                  <CardTitle className="flex items-center">
                    <LayoutList className="h-6 w-6 mr-2" /> Projektų skaičius per mėnesį ({selectedYear}) {selectedProjectIdForOverview ? `(Objektas: ${selectedProjectName})` : '(Visi objektai)'}
                  </CardTitle>
                  <CardDescription>
                    Kiek projektų buvo vykdoma kiekvieną mėnesį.
                  </CardDescription>
                </CardHeader>
                <CardContent className="h-[400px]">
                  {projectCountPerMonthData.length > 0 ? (
                    <ResponsiveContainer width="100%" height="100%">
                      <BarChart data={projectCountPerMonthData} margin={{ top: 20, right: 30, left: 20, bottom: 5 }}>
                        <CartesianGrid strokeDasharray="3 3" />
                        <XAxis dataKey="month" />
                        <YAxis allowDecimals={false} />
                        <Tooltip formatter={(value: number) => `${value} projektai`} />
                        <Legend />
                        <Bar dataKey="project_count" fill="#3B82F6" name="Projektų skaičius" />
                      </BarChart>
                    </ResponsiveContainer>
                  ) : (
                    <p className="text-gray-600 text-center py-4">Nėra projektų skaičiaus duomenų pasirinktiems metams.</p>
                  )}
                </CardContent>
              </Card>

              {/* Cost Structure per Year Section */}
              <Card className="mt-8">
                <CardHeader>
                  <CardTitle className="flex items-center">
                    <PieChartIcon className="h-6 w-6 mr-2" /> Sąnaudų struktūra per metus ({selectedYear}) {selectedProjectIdForOverview ? `(Objektas: ${selectedProjectName})` : '(Visi objektai)'}
                  </CardTitle>
                  <CardDescription>
                    Bendras sąnaudų pasiskirstymas (darbo jėga, medžiagos, kiti kaštai) per visus metus.
                  </CardDescription>
                </CardHeader>
                <CardContent className="h-[400px] flex items-center justify-center">
                  {yearlyCostStructureData.length > 0 ? (
                    <ResponsiveContainer width="100%" height="100%">
                      <PieChart>
                        <Pie
                          data={yearlyCostStructureData}
                          cx="50%"
                          cy="50%"
                          outerRadius={100}
                          fill="#8884d8"
                          dataKey="value"
                          nameKey="name"
                          label={({ name, percent }: { name: string; percent: number }) => `${name} (${(percent * 100).toFixed(1)}%)`}
                        >
                          {yearlyCostStructureData.map((_, index) => (
                            <Cell key={`cell-${index}`} fill={PIE_CHART_COLORS[index % PIE_CHART_COLORS.length]} />
                          ))}
                        </Pie>
                        <Tooltip formatter={(value: number) => `${value.toFixed(2)} €`} />
                        <Legend />
                      </PieChart>
                    </ResponsiveContainer>
                  ) : (
                    <p className="text-gray-600 text-center py-4">Nėra sąnaudų struktūros duomenų pasirinktiems metams.</p>
                  )}
                </CardContent>
              </Card>

              {/* NEW: Project-specific Hours Breakdown for Employee */}
              {effectiveProfile?.role === 'employee' && (
                <Card className="mt-8">
                  <CardHeader>
                    <CardTitle className="flex items-center">
                      <Clock className="h-6 w-6 mr-2" /> Mano valandų pasiskirstymas pagal objektus ({selectedYear})
                    </CardTitle>
                    <CardDescription>
                      Jūsų išdirbtų valandų ir viršvalandžių pasiskirstymas pagal objektus per pasirinktus metus.
                    </CardDescription>
                  </CardHeader>
                  <CardContent className="h-[400px]">
                    {workHoursSummaryProjectBreakdown.length > 0 ? (
                      <ResponsiveContainer width="100%" height="100%">
                        <BarChart data={workHoursSummaryProjectBreakdown} margin={{ top: 20, right: 30, left: 20, bottom: 5 }}>
                          <CartesianGrid strokeDasharray="3 3" />
                          <XAxis dataKey="project_name" angle={-45} textAnchor="end" height={120} interval={0} />
                          <YAxis tickFormatter={(value: number) => `${value.toFixed(0)} val.`} />
                          <Tooltip formatter={(value: number, name: string) => [`${value.toFixed(1)} val.`, name]} />
                          <Legend />
                          <Bar dataKey="normal_hours" stackId="a" fill={HOURS_CHART_COLORS.normal} name="Normalios valandos" />
                          <Bar dataKey="overtime_hours" stackId="a" fill={HOURS_CHART_COLORS.overtime} name="Viršvalandžiai" />
                        </BarChart>
                      </ResponsiveContainer>
                    ) : (
                      <p className="text-gray-600 text-center py-4">Nėra darbo valandų duomenų pagal objektus pasirinktiems metams.</p>
                    )}
                  </CardContent>
                </Card>
              )}
            </>
          )}
        </CardContent>
      </Card>
    </div>
  );
};

export default YearlyOverview;