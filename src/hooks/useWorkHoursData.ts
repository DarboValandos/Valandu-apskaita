import { useState, useEffect, useCallback } from 'react';
import { showError } from '@/utils/toast';
import { format, startOfMonth, endOfMonth, eachDayOfInterval, isWeekend } from 'date-fns';
import { isPublicHoliday } from '@/lib/utils';
import { Profile, Project, WorkEntry, MonthlyNorm, Company } from '@/types/supabase';

// Helper to calculate working days (can be moved to utils if not already there)
const calculateWorkingDays = (date: Date) => {
  const days = eachDayOfInterval({
    start: startOfMonth(date),
    end: endOfMonth(date),
  });
  return days.filter((day: Date) => !isWeekend(day) && !isPublicHoliday(day)).length;
};

interface UseWorkHoursDataResult {
  allEmployees: Profile[];
  projects: Project[];
  workEntries: WorkEntry[];
  monthlyNorms: MonthlyNorm[];
  allCompanies: Company[];
  loadingInitialData: boolean;
  currentMonthCompanyNorm: number | null;
  refetchAllData: () => void;
  setWorkEntries: React.Dispatch<React.SetStateAction<WorkEntry[]>>;
  companyWorkHourEntryMode: Company['work_hour_entry_mode'] | null;
  totalFilteredEmployeeCount: number;
}

export const useWorkHoursData = (
  currentDate: Date,
  effectiveProfile: Profile | null,
  effectiveCompanyId: string | null,
  effectiveUserId: string | null,
  adminViewingCompanyId: string | null,
  supabase: any, // SupabaseClient
  currentPage: number,
  itemsPerPage: number,
  searchTerm: string,
  showMissingHoursOnly: boolean, // NEW: Add showMissingHoursOnly
  missingDaysThreshold: number, // NEW: Add missingDaysThreshold
): UseWorkHoursDataResult => {
  const [allEmployees, setAllEmployees] = useState<Profile[]>([]);
  const [projects, setProjects] = useState<Project[]>([]);
  const [workEntries, setWorkEntries] = useState<WorkEntry[]>([]);
  const [monthlyNorms, setMonthlyNorms] = useState<MonthlyNorm[]>([]);
  const [allCompanies, setAllCompanies] = useState<Company[]>([]);
  const [loadingInitialData, setLoadingInitialData] = useState(true);
  const [currentMonthCompanyNorm, setCurrentMonthCompanyNorm] = useState<number | null>(null);
  const [companyWorkHourEntryMode, setCompanyWorkHourEntryMode] = useState<Company['work_hour_entry_mode'] | null>(null);
  const [totalFilteredEmployeeCount, setTotalFilteredEmployeeCount] = useState(0);

  const fetchWorkEntries = useCallback(async (employeeList: Profile[]) => {
    const start = format(startOfMonth(currentDate), 'yyyy-MM-dd');
    const end = format(endOfMonth(currentDate), 'yyyy-MM-dd');
    const currentEmployeeIds = employeeList.map(emp => emp.id);

    if (currentEmployeeIds.length === 0) {
      setWorkEntries([]);
      return;
    }

    const { data, error } = await supabase
      .from('work_entries')
      .select('*, projects(name)')
      .in('user_id', currentEmployeeIds)
      .gte('date', start)
      .lte('date', end);

    if (error) {
      console.error('useWorkHoursData: Error fetching work entries:', error);
      showError('Nepavyko įkelti darbo įrašų.');
    } else {
      setWorkEntries(data || []);
    }
  }, [currentDate, supabase]);

  const fetchAllInitialData = useCallback(async () => {
    setLoadingInitialData(true);
    if (!effectiveProfile || !effectiveUserId) {
      setLoadingInitialData(false);
      return;
    }

    const userRole = effectiveProfile.role;
    let employeesData: Profile[] = [];
    let projectsData: Project[] = [];
    let normsData: MonthlyNorm[] = [];
    let companiesData: Company[] = [];
    let currentCompanyWorkHourEntryMode: Company['work_hour_entry_mode'] | null = null;

    const year = currentDate.getFullYear();
    const month = currentDate.getMonth() + 1;

    const offset = (currentPage - 1) * itemsPerPage;

    if (userRole === 'admin') {
      const { data: fetchedCompanies, error: companiesError } = await supabase
        .from('companies')
        .select('id, name, created_at, added_by_user_id, address, vat_code, company_code, workweek_type, daily_hours_norm, annual_leave_days_norm, work_hour_entry_mode');
      if (companiesError) {
        console.error('useWorkHoursData: Error fetching all companies for admin:', companiesError);
        showError('Nepavyko įkelti įmonių sąrašo.');
      } else {
        companiesData = fetchedCompanies as Company[] || [];
      }
    }

    const companyIdToFilter = userRole === 'admin' ? adminViewingCompanyId : effectiveCompanyId;

    // Use the new RPC function for fetching filtered and paginated employees
    if (userRole === 'employee') {
      // For employee, they only see their own data, so we fetch just their profile
      employeesData = [effectiveProfile as Profile];
      setTotalFilteredEmployeeCount(1);
    } else { // Manager or Admin
      const { data: fetchedEmployees, error: employeesError } = await supabase.rpc('get_filtered_employees', {
        p_company_id: companyIdToFilter,
        p_search_term: searchTerm || null,
        p_show_missing_hours_only: showMissingHoursOnly,
        p_missing_days_threshold: missingDaysThreshold,
        p_year: year,
        p_month: month,
        p_offset: offset,
        p_limit: itemsPerPage,
      });

      if (employeesError) {
        console.error('useWorkHoursData: Error fetching employees via RPC:', employeesError);
        showError('Nepavyko įkelti darbuotojų sąrašo.');
        setTotalFilteredEmployeeCount(0);
        employeesData = [];
      } else {
        employeesData = (fetchedEmployees || []).map((emp: any) => ({
          ...emp,
          company_details: emp.company_name ? { name: emp.company_name } : null,
        })) as Profile[];
        setTotalFilteredEmployeeCount(fetchedEmployees?.[0]?.total_rows || 0);
      }
    }

    // Fetch projects
    let projectsQuery = supabase
      .from('projects')
      .select('id, name, description, company_id, client_name, created_at, start_date, end_date, status, progress_percentage, material_cost, other_cost, revenue, desired_profit_margin');
    
    if (companyIdToFilter) {
      projectsQuery = projectsQuery.eq('company_id', companyIdToFilter);
    } else if (userRole === 'employee') {
      // Employee only sees projects they are assigned to, but this is handled by RLS
      // For now, we fetch all projects for their company if available, or none.
      if (effectiveCompanyId) {
        projectsQuery = projectsQuery.eq('company_id', effectiveCompanyId);
      } else {
        projectsQuery = projectsQuery.eq('company_id', '00000000-0000-0000-0000-000000000000'); // Return no projects
      }
    }

    const { data: fetchedProjects, error: projectsError } = await projectsQuery.order('name', { ascending: true });
    if (projectsError) {
      console.error('useWorkHoursData: Error fetching projects:', projectsError);
      showError('Nepavyko įkelti projektų sąrašo.');
    } else {
      projectsData = fetchedProjects as Project[] || [];
    }

    // Fetch monthly norms
    let normsQuery = supabase
      .from('monthly_norms')
      .select('*')
      .eq('year', year)
      .eq('month', month);

    if (companyIdToFilter) {
      normsQuery = normsQuery.eq('company_id', companyIdToFilter);
    } else if (userRole === 'employee' && effectiveCompanyId) {
      normsQuery = normsQuery.eq('company_id', effectiveCompanyId);
    } else if (userRole === 'admin' && !companyIdToFilter) {
      // Admin viewing all companies, fetch all norms
    } else {
      normsQuery = normsQuery.eq('company_id', '00000000-0000-0000-0000-000000000000'); // Return no norms
    }

    const { data: fetchedNorms, error: normsError } = await normsQuery;
    if (normsError) {
      console.error('useWorkHoursData: Error fetching monthly norms:', normsError);
      showError('Nepavyko įkelti mėnesio normų.');
    } else {
      normsData = fetchedNorms || [];
    }

    // Fetch company work hour entry mode
    if (companyIdToFilter) {
      const { data: singleCompanyData, error: singleCompanyError } = await supabase
        .from('companies')
        .select('work_hour_entry_mode')
        .eq('id', companyIdToFilter)
        .single();
      
      if (singleCompanyError && singleCompanyError.code !== 'PGRST116') {
        console.error('useWorkHoursData: Error fetching single company work_hour_entry_mode:', singleCompanyError);
        showError('Nepavyko įkelti įmonės darbo valandų įvedimo nustatymų.');
      } else {
        currentCompanyWorkHourEntryMode = singleCompanyData?.work_hour_entry_mode || 'half_hour_precision';
      }
    } else if (userRole === 'admin' && companiesData.length > 0) {
      // If admin is viewing all companies, default to first company's mode or a default
      currentCompanyWorkHourEntryMode = companiesData[0]?.work_hour_entry_mode || 'half_hour_precision';
    } else {
      currentCompanyWorkHourEntryMode = 'half_hour_precision';
    }


    setAllEmployees(employeesData);
    setProjects(projectsData);
    setMonthlyNorms(normsData);
    setAllCompanies(companiesData);
    setCompanyWorkHourEntryMode(currentCompanyWorkHourEntryMode);
    setLoadingInitialData(false);
  }, [currentDate, effectiveProfile, effectiveUserId, adminViewingCompanyId, effectiveCompanyId, supabase, currentPage, itemsPerPage, searchTerm, showMissingHoursOnly, missingDaysThreshold]);

  useEffect(() => {
    if (effectiveProfile) {
      fetchAllInitialData();
    }
  }, [effectiveProfile, effectiveCompanyId, adminViewingCompanyId, currentDate, fetchAllInitialData, currentPage, searchTerm, showMissingHoursOnly, missingDaysThreshold]);

  useEffect(() => {
    if (effectiveProfile && allEmployees.length > 0) {
      fetchWorkEntries(allEmployees);
    } else if (effectiveProfile && allEmployees.length === 0) {
      setWorkEntries([]);
    }
  }, [allEmployees, currentDate, effectiveProfile, fetchWorkEntries]);

  useEffect(() => {
    const companyIdToUse = effectiveProfile?.role === 'admin' ? adminViewingCompanyId : effectiveCompanyId;
    if (companyIdToUse && monthlyNorms.length > 0) {
      const year = currentDate.getFullYear();
      const month = currentDate.getMonth() + 1;
      const specificNorm = monthlyNorms.find(
        norm => norm.company_id === companyIdToUse && norm.year === year && norm.month === month
      );
      setCurrentMonthCompanyNorm(specificNorm?.hours_norm || calculateWorkingDays(currentDate) * 8);
    } else if (effectiveProfile?.role === 'admin' && !companyIdToUse) {
      setCurrentMonthCompanyNorm(calculateWorkingDays(currentDate) * 8);
    } else {
      setCurrentMonthCompanyNorm(calculateWorkingDays(currentDate) * 8);
    }
  }, [monthlyNorms, effectiveCompanyId, currentDate, effectiveProfile?.role, adminViewingCompanyId]);

  const refetchAllData = useCallback(() => {
    fetchAllInitialData();
  }, [fetchAllInitialData]);

  return {
    allEmployees,
    projects,
    workEntries,
    monthlyNorms,
    allCompanies,
    loadingInitialData,
    currentMonthCompanyNorm,
    refetchAllData,
    setWorkEntries,
    companyWorkHourEntryMode,
    totalFilteredEmployeeCount,
  };
};