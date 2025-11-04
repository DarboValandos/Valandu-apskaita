import React, { useState, useEffect, useMemo } from 'react';
import EmployeeCostPerformance from '@/components/analytics/EmployeeCostPerformance';
import { Loader2, Search } from 'lucide-react';
import { useSupabase } from '@/components/SessionContextProvider';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Label } from '@/components/ui/label';
import { Company, Profile } from '@/types/supabase';
import { showError } from '@/utils/toast';
import { Input } from '@/components/ui/input';
import { useQuery } from '@tanstack/react-query'; // Import useQuery
import { format, parseISO, startOfMonth, endOfMonth, isAfter } from 'date-fns'; // Import date-fns functions

const EmployeeAnalytics: React.FC = () => {
  const { profile, loading, supabase } = useSupabase();
  const [companies, setCompanies] = useState<Company[]>([]);
  const [loadingCompanies, setLoadingCompanies] = useState(true);
  const [selectedCompanyIdForAnalytics, setSelectedCompanyIdForAnalytics] = useState<string | null>(null);
  const [selectedEmployeeIdForAnalytics, setSelectedEmployeeIdForAnalytics] = useState<string | null>(null);
  const [searchTerm, setSearchTerm] = useState('');
  const [selectedMonth, setSelectedMonth] = useState<Date>(new Date()); // NEW: State for selected month

  useEffect(() => {
    console.log('EmployeeAnalytics: Selected Month:', format(selectedMonth, 'yyyy-MM-dd')); // DEBUG LOG
  }, [selectedMonth]);


  const fetchCompanies = async () => {
    setLoadingCompanies(true);
    const { data, error } = await supabase
      .from('companies')
      .select('id, name, created_at, added_by_user_id, address, vat_code, company_code, workweek_type, daily_hours_norm, annual_leave_days_norm, work_hour_entry_mode')
      .order('name', { ascending: true });

    if (error) {
      console.error('Error fetching companies for analytics:', error);
      showError('Nepavyko įkelti įmonių sąrašo analizei.');
    } else {
      setCompanies(data as Company[] || []);
    }
    setLoadingCompanies(false);
  };

  useEffect(() => {
    if (profile?.role === 'admin') {
      fetchCompanies();
    } else {
      setLoadingCompanies(false);
    }
  }, [profile?.role, supabase]);

  // Fetch all employees for the selected company (or all companies if admin and no company selected)
  const { data: allEmployees = [], isLoading: isLoadingAllEmployees } = useQuery<Profile[]>({
    queryKey: ['allEmployeesForAnalyticsPage', selectedCompanyIdForAnalytics, profile?.role, selectedMonth.toISOString()], // Add selectedMonth to queryKey
    queryFn: async (): Promise<Profile[]> => {
      if (!profile) return [];
      let query = supabase
        .from('profiles')
        .select('id, first_name, last_name, email, role, company_id, job_title, start_date, annual_leave_days, remaining_leave_days, individual_weekly_hours_norm, avatar_url, phone_number, created_at, manager_approval_status, approved_by_manager, termination_date')
        .eq('role', 'employee') // ONLY fetch employees
        .order('last_name', { ascending: true });

      if (profile.role === 'admin') {
        if (selectedCompanyIdForAnalytics) {
          query = query.eq('company_id', selectedCompanyIdForAnalytics);
        }
      } else if (profile.role === 'manager' && profile.company_id) {
        query = query.eq('company_id', profile.company_id);
      } else {
        return [];
      }
      
      const { data, error } = await query;
      if (error) throw error;

      // NEW: Filter by termination_date based on selectedMonth
      const filteredByTerminationDate = (data || []).filter(employee => {
        if (!employee.termination_date) {
          return true; // Employee is not terminated
        }
        const terminationDate = parseISO(employee.termination_date);
        // Include employee if the start of the selected month is NOT after the end of their termination month
        return !isAfter(startOfMonth(selectedMonth), endOfMonth(terminationDate));
      });

      return filteredByTerminationDate as Profile[];
    },
    enabled: !!profile && (profile.role === 'admin' || (profile.role === 'manager' && !!profile.company_id)),
  });

  // NEW: Filter employees based on search term
  const filteredEmployees = useMemo(() => {
    if (!searchTerm) {
      return allEmployees;
    }
    const lowerCaseSearchTerm = searchTerm.toLowerCase();
    return allEmployees.filter((employee: Profile) =>
      employee.first_name?.toLowerCase().includes(lowerCaseSearchTerm) ||
      employee.last_name?.toLowerCase().includes(lowerCaseSearchTerm) ||
      employee.email?.toLowerCase().includes(lowerCaseSearchTerm) ||
      employee.job_title?.toLowerCase().includes(lowerCaseSearchTerm)
    );
  }, [allEmployees, searchTerm]);

  // NEW: Reset selected employee when search term changes
  useEffect(() => {
    setSelectedEmployeeIdForAnalytics(null);
  }, [searchTerm, selectedCompanyIdForAnalytics]);


  if (loading || isLoadingAllEmployees) {
    return (
      <div className="flex items-center justify-center min-h-[calc(100vh-64px)]">
        <Loader2 className="h-8 w-8 animate-spin text-blue-600 mr-2" />
        <p className="text-lg text-gray-600">Kraunama darbuotojų analitikos informacija...</p>
      </div>
    );
  }

  if (!profile || (profile.role !== 'admin' && profile.role !== 'manager')) {
    return (
      <div className="p-6 bg-white rounded-lg shadow-md">
        <h2 className="text-3xl font-bold text-gray-800 mb-6">Darbuotojų Analizė</h2>
        <p className="text-red-500">Jūs neturite pakankamai teisių peržiūrėti šį puslapį.</p>
      </div>
    );
  }

  const canSelectCompany = profile.role === 'admin';

  return (
    <div className="p-6">
      {canSelectCompany && (
        <div className="mb-6">
          <Label htmlFor="company-select-analytics" className="text-gray-700">Pasirinkite įmonę analizei:</Label>
          <Select
            value={selectedCompanyIdForAnalytics || 'all'}
            onValueChange={(value) => {
              const newSelectedId = value === 'all' ? null : value;
              setSelectedCompanyIdForAnalytics(newSelectedId);
              setSelectedEmployeeIdForAnalytics(null); // Reset employee selection when company changes
              setSearchTerm(''); // Clear search term when company changes
            }}
            disabled={loadingCompanies}
          >
            <SelectTrigger id="company-select-analytics" className="w-full mt-1">
              <SelectValue placeholder="Visos įmonės" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="all">Visos įmonės</SelectItem>
              {companies.map((company) => (
                <SelectItem key={company.id} value={company.id}>
                  {company.name}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
      )}

      {/* NEW: Search Box */}
      <div className="relative mb-4">
        <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
        <Input
          placeholder="Ieškoti darbuotojų..."
          value={searchTerm}
          onChange={(e) => setSearchTerm(e.target.value)}
          className="pl-9"
          disabled={isLoadingAllEmployees}
        />
      </div>

      <EmployeeCostPerformance
        adminSelectedCompanyIdForAnalytics={selectedCompanyIdForAnalytics}
        selectedEmployeeIdForAnalytics={selectedEmployeeIdForAnalytics}
        setSelectedEmployeeIdForAnalytics={setSelectedEmployeeIdForAnalytics}
        allEmployees={filteredEmployees}
        isLoadingAllEmployees={isLoadingAllEmployees}
        selectedMonth={selectedMonth} // Pass selectedMonth
        setSelectedMonth={setSelectedMonth} // Pass setSelectedMonth
      />
    </div>
  );
};

export default EmployeeAnalytics;