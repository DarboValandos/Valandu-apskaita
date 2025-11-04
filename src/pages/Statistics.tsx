import { useState, useMemo, useCallback } from 'react';
import { useSupabase } from '@/components/SessionContextProvider';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { Loader2, ChevronLeft, ChevronRight, Clock, FileText, TrendingUp, Users, Banknote, Euro, Search, Calculator, Trash2 } from 'lucide-react';
import { showError, showSuccess } from '@/utils/toast';
import { format, startOfMonth, endOfMonth, addMonths, subMonths, parseISO, isWeekend, eachDayOfInterval, isAfter } from 'date-fns';
import { lt } from 'date-fns/locale';
import { Profile, WorkEntry, MonthlyNorm, EmployeeSalary, EmployeeSummary, MonthlyTotals } from '@/types/supabase';
import { cn, isPublicHoliday } from '@/lib/utils';
import { useMutation, useQueryClient, useQuery } from '@tanstack/react-query';
import { Checkbox } from '@/components/ui/checkbox';
import { Input } from '@/components/ui/input';
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
  AlertDialogTrigger,
} from '@/components/ui/alert-dialog';
import ExportStatisticsToExcel from '@/components/ExportStatisticsToExcel';
import { useMonthlyWorkEntriesDeletion } from '@/hooks/useMonthlyWorkEntriesDeletion';
import { getHourlyRateForDate } from '@/utils/projectCalculations'; // Import the utility function

// Pagalbinė funkcija darbo dienoms skaičiuoti
const calculateWorkingDays = (date: Date) => {
  const days = eachDayOfInterval({
    start: startOfMonth(date),
    end: endOfMonth(date),
  });
  return days.filter(day => !isWeekend(day) && !isPublicHoliday(day)).length;
};

const Statistics = () => {
  const { supabase, session, effectiveProfile, effectiveCompanyId, effectiveUserId } = useSupabase();
  const queryClient = useQueryClient();
  const [selectedDate, setSelectedDate] = useState(new Date());
  const [searchTerm, setSearchTerm] = useState('');
  const [showLeaveWarningDialog, setShowLeaveWarningDialog] = useState(false);
  const [employeeForWarning, setEmployeeForWarning] = useState<{ id: string; firstName: string; lastName: string; newPaidStatus: boolean } | null>(null);
  const [settledEmployees, setSettledEmployees] = useState<Set<string>>(new Set());

  const handleMonthChange = (direction: 'prev' | 'next') => {
    setSelectedDate(prevDate => (
      direction === 'prev' ? subMonths(prevDate, 1) : addMonths(prevDate, 1)
    ));
  };

  const year = selectedDate.getFullYear();
  const month = selectedDate.getMonth() + 1;
  const monthKey = format(selectedDate, 'yyyy-MM');
  const start = format(startOfMonth(selectedDate), 'yyyy-MM-dd');
  const end = format(endOfMonth(selectedDate), 'yyyy-MM-dd');

  const { data: employeesInCompany = [], isLoading: isLoadingEmployees } = useQuery<Profile[]>({
    queryKey: ['employeesInCompany', effectiveCompanyId, effectiveProfile?.role, selectedDate.toISOString()],
    queryFn: async (): Promise<Profile[]> => {
      if (!effectiveProfile || !effectiveUserId) return [];
      const userRole = effectiveProfile.role;

      let query = supabase
        .from('profiles')
        .select('id, first_name, last_name, email, role, company_id, job_title, start_date, avatar_url, phone_number, created_at, annual_leave_days, remaining_leave_days, individual_weekly_hours_norm, manager_approval_status, approved_by_manager, termination_date')
        .neq('role', 'manager')
        .order('last_name', { ascending: true });

      if (userRole === 'employee') {
        query = query.eq('id', effectiveProfile.id);
      } else if (effectiveCompanyId) {
        query = query.eq('company_id', effectiveCompanyId);
      } else {
        return [];
      }

      const { data, error } = await query;

      if (error) {
        console.error('Statistics: Error fetching employees:', error);
        showError('Nepavyko įkelti darbuotojų sąrašo.');
        return [];
      }

      const filteredByTerminationDate = (data || []).filter(employee => {
        if (!employee.termination_date) {
          return true;
        }
        const terminationDate = parseISO(employee.termination_date);
        return !isAfter(startOfMonth(selectedDate), endOfMonth(terminationDate));
      });

      return filteredByTerminationDate as Profile[];
    },
    enabled: !!session?.user && !!effectiveProfile && !!effectiveUserId && (!!effectiveCompanyId || effectiveProfile?.role === 'employee'),
  });

  const filteredEmployees = useMemo(() => {
    if (!searchTerm) {
      return employeesInCompany;
    }
    const lowerCaseSearchTerm = searchTerm.toLowerCase();
    return (employeesInCompany as Profile[]).filter((employee: Profile) =>
      employee.first_name?.toLowerCase().includes(lowerCaseSearchTerm) ||
      employee.last_name?.toLowerCase().includes(lowerCaseSearchTerm) ||
      employee.email?.toLowerCase().includes(lowerCaseSearchTerm) ||
      employee.job_title?.toLowerCase().includes(lowerCaseSearchTerm) ||
      employee.phone_number?.toLowerCase().includes(lowerCaseSearchTerm)
    );
  }, [employeesInCompany, searchTerm]);

  const employeeIds = useMemo(() => (filteredEmployees as Profile[])?.map((emp: Profile) => emp.id) || [], [filteredEmployees]);

  // NEW: Fetch employee_summary data
  const { data: employeeSummaries = [], isLoading: isLoadingEmployeeSummaries } = useQuery<EmployeeSummary[]>({
    queryKey: ['employeeSummaries', effectiveCompanyId, monthKey, employeeIds],
    queryFn: async (): Promise<EmployeeSummary[]> => {
      if (!effectiveCompanyId || employeeIds.length === 0) return [];
      const { data, error } = await supabase
        .from('employee_summary')
        .select('*')
        .eq('company_id', effectiveCompanyId)
        .eq('month', monthKey)
        .in('employee_id', employeeIds);

      if (error && error.code !== 'PGRST116') {
        console.error('Statistics: Error fetching employee summaries:', error);
        showError('Nepavyko įkelti darbuotojų suvestinių.');
        return [];
      }
      return data || [];
    },
    enabled: !!effectiveCompanyId && employeeIds.length > 0,
  });

  // NEW: Fetch monthly_totals data
  const { data: monthlyTotals = null, isLoading: isLoadingMonthlyTotals } = useQuery<MonthlyTotals | null>({
    queryKey: ['monthlyTotals', effectiveCompanyId, monthKey],
    queryFn: async (): Promise<MonthlyTotals | null> => {
      if (!effectiveCompanyId) return null;
      const { data, error } = await supabase
        .from('monthly_totals')
        .select('*')
        .eq('company_id', effectiveCompanyId)
        .eq('month', monthKey)
        .single();

      if (error && error.code !== 'PGRST116') {
        console.error('Statistics: Error fetching monthly totals:', error);
        showError('Nepavyko įkelti mėnesio totalų.');
        return null;
      }
      return data || null;
    },
    enabled: !!effectiveCompanyId,
  });

  // Fetch only leave/absence work entries for detailed counts
  const { data: leaveAbsenceWorkEntries = [], isLoading: isLoadingLeaveAbsenceWorkEntries } = useQuery<WorkEntry[]>({
    queryKey: ['leaveAbsenceWorkEntries', effectiveCompanyId, start, end, employeeIds],
    queryFn: async (): Promise<WorkEntry[]> => {
      if (employeeIds.length === 0) return [];
      const { data, error } = await supabase
        .from('work_entries')
        .select('id, user_id, project_id, hours, date, entry_type, description, created_at, updated_at, created_by_user_id, approved, paid_leave, entry_mode_at_creation, start_time, end_time, break_time') // Select all required fields
        .in('user_id', employeeIds)
        .in('entry_type', ['leave', 'absence'])
        .gte('date', start)
        .lte('date', end);

      if (error) {
        console.error('Statistics: Error fetching leave/absence work entries:', error);
        showError('Nepavyko įkelti atostogų/ligos įrašų.');
        return [];
      }
      return data || [];
    },
    enabled: employeeIds.length > 0,
  });

  const { data: allWorkEntriesForMonth = [], isLoading: isLoadingAllWorkEntriesForMonth } = useQuery<WorkEntry[]>({
    queryKey: ['allWorkEntriesForStatistics', effectiveCompanyId, start, end, employeeIds],
    queryFn: async (): Promise<WorkEntry[]> => {
      if (employeeIds.length === 0) return [];
      const { data, error } = await supabase
        .from('work_entries')
        .select('id, user_id, project_id, hours, date, entry_type, description, created_at, updated_at, created_by_user_id, approved, paid_leave, entry_mode_at_creation, start_time, end_time, break_time')
        .in('user_id', employeeIds)
        .gte('date', start)
        .lte('date', end);

      if (error) {
        console.error('Statistics: Error fetching all work entries for month:', error);
        showError('Nepavyko įkelti visų darbo įrašų mėnesiui.');
        return [];
      }
      return data || [];
    },
    enabled: employeeIds.length > 0,
  });

  const { data: monthlyNorms = [], isLoading: isLoadingMonthlyNorms } = useQuery<MonthlyNorm[]>({
    queryKey: ['monthlyNorms', effectiveCompanyId, year, month],
    queryFn: async () => {
      if (!effectiveCompanyId) return [];
      const { data, error } = await supabase
        .from('monthly_norms')
        .select('*')
        .eq('company_id', effectiveCompanyId)
        .eq('year', year)
        .eq('month', month);

      if (error && error.code !== 'PGRST116') {
        console.error('Statistics: Error fetching monthly norms:', error);
        showError('Nepavyko įkelti mėnesio normų.');
        return [];
      }
      return data || [];
    },
    enabled: !!effectiveCompanyId,
  });

  const { data: employeeSalaries = [], isLoading: isLoadingSalaries } = useQuery<EmployeeSalary[]>({
    queryKey: ['employeeSalaries', effectiveCompanyId, end, employeeIds],
    queryFn: async () => {
      if (employeeIds.length === 0) return [];
      const { data: salariesData, error: salariesError } = await supabase
        .from('employee_salaries')
        .select('*')
        .in('user_id', employeeIds)
        .lte('effective_date', end)
        .order('effective_date', { ascending: false });

      if (salariesError) {
        console.error('Statistics: Error fetching employee salaries:', salariesError);
        showError('Nepavyko įkelti darbuotojų atlyginimų duomenų.');
        return [];
      }
      return salariesData || [];
    },
    enabled: employeeIds.length > 0,
  });

  const loadingStats = isLoadingEmployees || isLoadingEmployeeSummaries || isLoadingMonthlyTotals || isLoadingLeaveAbsenceWorkEntries || isLoadingAllWorkEntriesForMonth || isLoadingMonthlyNorms || isLoadingSalaries;

  const calculateEmployeeSummary = useCallback((employee: Profile) => {
    const summary = employeeSummaries.find(s => s.employee_id === employee.id);
    const employeeLeaveAbsenceEntries = leaveAbsenceWorkEntries.filter(entry => entry.user_id === employee.id);
    const employeeWorkEntriesForMonth = allWorkEntriesForMonth.filter(entry => entry.user_id === employee.id); // All work entries for the month

    const totalHoursWorked = summary?.total_hours || 0; // This is total hours from DB summary

    const leaveDays = employeeLeaveAbsenceEntries.filter(entry => entry.entry_type === 'leave').length;
    const paidLeaveDays = employeeLeaveAbsenceEntries.filter(entry => entry.entry_type === 'leave' && entry.paid_leave).length;
    const absenceDays = employeeLeaveAbsenceEntries.filter(entry => entry.entry_type === 'absence').length;

    const specificMonthlyNorm = monthlyNorms.find(
      norm => norm.company_id === employee.company_id && norm.year === year && norm.month === month
    );
    let adjustedNorm = specificMonthlyNorm?.hours_norm || (calculateWorkingDays(selectedDate) * 8);
    adjustedNorm = Math.max(0, adjustedNorm - ((leaveDays + absenceDays) * 8));

    // Recalculate normal and overtime hours based on totalHoursWorked (from DB summary)
    const hoursWithoutOvertime = Math.min(totalHoursWorked, adjustedNorm);
    const overtime = Math.max(0, totalHoursWorked - adjustedNorm);

    // --- NEW: Detailed payment calculation ---
    let calculatedPayment = 0;
    let hasUnspecifiedRate = false;
    let totalBillableHoursForCalculation = 0; // Sum of actual hours + paid leave hours (8h/day)

    // Group entries by date and calculate daily billable hours
    const dailyBillableHoursMap = new Map<string, { date: Date; hours: number; isPaidLeave: boolean }>();

    employeeWorkEntriesForMonth.forEach(entry => {
        const entryDate = parseISO(entry.date);
        const dateKey = format(entryDate, 'yyyy-MM-dd');
        let dailyHours = dailyBillableHoursMap.get(dateKey)?.hours || 0;
        let isPaidLeave = dailyBillableHoursMap.get(dateKey)?.isPaidLeave || false;

        if (entry.entry_type === 'hours' && entry.hours !== null && entry.hours > 0) {
            dailyHours += entry.hours;
        } else if (entry.entry_type === 'leave' && entry.paid_leave) {
            dailyHours += 8; // Assuming 8 hours per paid leave day
            isPaidLeave = true;
        }
        dailyBillableHoursMap.set(dateKey, { date: entryDate, hours: dailyHours, isPaidLeave });
        totalBillableHoursForCalculation += dailyHours;
    });

    // Determine normal and overtime hours for the month
    let remainingHoursForNorm = adjustedNorm;
    let hoursToPayAtNormalRate = Math.min(totalBillableHoursForCalculation, remainingHoursForNorm);
    let hoursToPayAtOvertimeRate = Math.max(0, totalBillableHoursForCalculation - hoursToPayAtNormalRate);

    // Iterate through daily entries to apply rates and calculate total payment
    const sortedDailyEntries = Array.from(dailyBillableHoursMap.values()).sort((a, b) => a.date.getTime() - b.date.getTime());

    for (const dailyEntry of sortedDailyEntries) {
        const hourlyRate = getHourlyRateForDate(employee.id, dailyEntry.date, employeeSalaries);

        if (hourlyRate === null || hourlyRate === 0) {
            hasUnspecifiedRate = true;
            break; // If any day has an unspecified rate, the total payment is null
        }

        let hoursForThisDay = dailyEntry.hours;
        let costForThisDay = 0;

        // Distribute daily hours between normal and overtime buckets
        let normalHoursFromDay = 0;
        let overtimeHoursFromDay = 0;

        if (hoursToPayAtNormalRate > 0) {
            normalHoursFromDay = Math.min(hoursForThisDay, hoursToPayAtNormalRate);
            hoursToPayAtNormalRate -= normalHoursFromDay;
            hoursForThisDay -= normalHoursFromDay;
            costForThisDay += normalHoursFromDay * hourlyRate;
        }

        if (hoursToPayAtOvertimeRate > 0 && hoursForThisDay > 0) {
            overtimeHoursFromDay = Math.min(hoursForThisDay, hoursToPayAtOvertimeRate);
            hoursToPayAtOvertimeRate -= overtimeHoursFromDay;
            hoursForThisDay -= overtimeHoursFromDay;
            costForThisDay += overtimeHoursFromDay * hourlyRate * 1.5;
        }
        
        calculatedPayment += costForThisDay;
    }

    const paymentForTotalHours = hasUnspecifiedRate ? null : calculatedPayment;

    const hasLeaveDays = leaveDays > 0;
    const allLeaveDaysPaid = hasLeaveDays && paidLeaveDays === leaveDays;

    return { totalHoursWorked, adjustedNorm, overtime, leaveDays, paidLeaveDays, absenceDays, hoursWithoutOvertime, paymentForTotalHours, hasUnspecifiedRate, hasLeaveDays, allLeaveDaysPaid };
  }, [employeeSummaries, leaveAbsenceWorkEntries, allWorkEntriesForMonth, monthlyNorms, selectedDate, year, month, employeeSalaries]);

  const companySummary = useMemo(() => {
    let totalCompanyHoursWorked = monthlyTotals?.total_hours || 0;
    let totalCompanyOvertime = 0;
    let totalCompanyHoursWithoutOvertime = 0;
    let totalCompanyPayment: number | null = 0; // Initialize to 0 for aggregation
    let hasUnspecifiedRates = false;

    (filteredEmployees as Profile[]).forEach((employee: Profile) => {
      const { overtime, hoursWithoutOvertime, hasUnspecifiedRate, paymentForTotalHours } = calculateEmployeeSummary(employee);
      totalCompanyOvertime += overtime;
      totalCompanyHoursWithoutOvertime += hoursWithoutOvertime;
      if (hasUnspecifiedRate) {
        hasUnspecifiedRates = true;
      }
      if (paymentForTotalHours !== null) {
        if (totalCompanyPayment !== null) { // Only add if totalCompanyPayment is not already null
          totalCompanyPayment += paymentForTotalHours;
        }
      } else {
        hasUnspecifiedRates = true; // If any employee has null payment, the total is also null
      }
    });

    if (hasUnspecifiedRates) {
      totalCompanyPayment = null;
    }

    const companyWideMonthlyNormEntry = monthlyNorms.find(
      norm => norm.company_id === effectiveCompanyId && norm.year === year && norm.month === month
    );
    const totalCompanyNorm = companyWideMonthlyNormEntry?.hours_norm || (calculateWorkingDays(selectedDate) * 8);

    return { totalCompanyHoursWorked, totalCompanyNorm, totalCompanyOvertime, totalCompanyHoursWithoutOvertime, totalCompanyPayment, hasUnspecifiedRates };
  }, [monthlyTotals, filteredEmployees, calculateEmployeeSummary, monthlyNorms, effectiveCompanyId, year, month, selectedDate]);

  const totalLeaveDays = useMemo(() => {
    return leaveAbsenceWorkEntries.filter(entry => entry.entry_type === 'leave').length;
  }, [leaveAbsenceWorkEntries]);

  const totalEmployeesCount = useMemo(() => {
    return (employeesInCompany as Profile[]).length;
  }, [employeesInCompany]);

  const canViewCompanyStats = effectiveProfile && (effectiveProfile.role === 'admin' || effectiveProfile.role === 'manager');
  const isEmployeeViewingOwnStats = effectiveProfile?.role === 'employee';
  const canManageLeave = effectiveProfile && (effectiveProfile.role === 'admin' || effectiveProfile.role === 'manager');
  const canMarkAsSettled = effectiveProfile && (effectiveProfile.role === 'admin' || effectiveProfile.role === 'manager');
  const canExportExcel = effectiveProfile && (effectiveProfile.role === 'admin' || effectiveProfile.role === 'manager');

  const updateAllLeaveEntriesMutation = useMutation({
    mutationFn: async ({ employeeId, newPaidStatus }: { employeeId: string; newPaidStatus: boolean }) => {
      const startOfMonthFormatted = format(startOfMonth(selectedDate), 'yyyy-MM-dd');
      const endOfMonthFormatted = format(endOfMonth(selectedDate), 'yyyy-MM-dd');

      const { error } = await supabase
        .from('work_entries')
        .update({ paid_leave: newPaidStatus })
        .eq('user_id', employeeId)
        .eq('entry_type', 'leave')
        .gte('date', startOfMonthFormatted)
        .lte('date', endOfMonthFormatted);

      if (error) throw error;
      return { employeeId, newPaidStatus };
    },
    onSuccess: () => {
      showSuccess('Atostogų apmokėjimo statusas sėkmingai atnaujintas!');
      queryClient.invalidateQueries({ queryKey: ['leaveAbsenceWorkEntries'] }); // Invalidate only leave/absence entries
      queryClient.invalidateQueries({ queryKey: ['employeeSummaries'] }); // Invalidate employee summaries
      queryClient.invalidateQueries({ queryKey: ['monthlyTotals'] }); // Invalidate monthly totals
      queryClient.invalidateQueries({ queryKey: ['employeesInCompany'] }); // Invalidate to refresh remaining_leave_days
      queryClient.invalidateQueries({ queryKey: ['allWorkEntriesForStatistics'] }); // Invalidate all work entries for recalculation
    },
    onError: (err) => {
      showError(err);
    },
  });

  const handleToggleAllPaidLeave = async (employeeId: string, newPaidStatus: boolean) => {
    if (!canManageLeave) {
      showError('Jūs neturite leidimo valdyti atostogų apmokėjimo.');
      return;
    }

    const employee = employeesInCompany.find(emp => emp.id === employeeId);
    if (!employee) {
      showError('Darbuotojas nerastas.');
      return;
    }

    if (newPaidStatus && employee.remaining_leave_days <= 0) {
      setEmployeeForWarning({
        id: employee.id,
        firstName: employee.first_name || '',
        lastName: employee.last_name || '',
        newPaidStatus: newPaidStatus,
      });
      setShowLeaveWarningDialog(true);
    } else {
      await updateAllLeaveEntriesMutation.mutateAsync({ employeeId, newPaidStatus });
    }
  };

  const handleConfirmLeaveWarning = async () => {
    if (employeeForWarning) {
      await updateAllLeaveEntriesMutation.mutateAsync({
        employeeId: employeeForWarning.id,
        newPaidStatus: employeeForWarning.newPaidStatus,
      });
    }
    setShowLeaveWarningDialog(false);
    setEmployeeForWarning(null);
  };

  const handleToggleSettled = (employeeId: string, isChecked: boolean) => {
    setSettledEmployees(prev => {
      const newSet = new Set(prev);
      if (isChecked) {
        newSet.add(employeeId);
      } else {
        newSet.delete(employeeId);
      }
      return newSet;
    });
  };

  const activeEmployees = useMemo(() => {
    return filteredEmployees.filter(emp => !settledEmployees.has(emp.id));
  }, [filteredEmployees, settledEmployees]);

  const settledEmployeesList = useMemo(() => {
    return filteredEmployees.filter(emp => settledEmployees.has(emp.id));
  }, [filteredEmployees, settledEmployees]);

  const {
    deleteAllMonthlyWorkEntriesMutation,
    canDeleteAllMonthlyEntries,
  } = useMonthlyWorkEntriesDeletion(selectedDate, effectiveProfile, effectiveCompanyId, effectiveCompanyId, session);


  if (loadingStats) {
    return (
      <div className="flex items-center justify-center min-h-[calc(100vh-64px)]">
        <Loader2 className="h-8 w-8 animate-spin text-blue-600 mr-2" />
        <p className="text-lg text-gray-600">Kraunama statistika...</p>
      </div>
    );
  }

  if (!effectiveProfile || (!effectiveCompanyId && !isEmployeeViewingOwnStats)) {
    return (
      <div className="p-6 bg-white rounded-lg shadow-md">
        <h2 className="text-3xl font-bold text-gray-800 mb-6">Statistika</h2>
        <p className="text-red-500">Jūs neturite priskirtos įmonės arba pakankamų teisių peržiūrėti šį puslapį.</p>
      </div>
    );
  }

  return (
    <div className="p-6 space-y-8">
      <Card>
        <CardHeader className="flex flex-col space-y-2">
          <div className="flex flex-row items-center justify-between">
            <CardTitle className="text-3xl font-bold text-gray-800">Mėnesio Statistika</CardTitle>
            <div className="flex items-center space-x-2">
              <Button variant="outline" size="icon" onClick={() => handleMonthChange('prev')}>
                <ChevronLeft className="h-4 w-4" />
              </Button>
              <span className="text-lg font-medium">
                {format(selectedDate, 'yyyy LLLL', { locale: lt })}
              </span>
              <Button variant="outline" size="icon" onClick={() => handleMonthChange('next')}>
                <ChevronRight className="h-4 w-4" />
              </Button>
              {canExportExcel && (
                <ExportStatisticsToExcel
                  employees={filteredEmployees}
                  currentDate={selectedDate}
                  isLoading={loadingStats}
                  calculateEmployeeSummary={calculateEmployeeSummary}
                  companySummary={companySummary}
                  totalLeaveDays={totalLeaveDays}
                  totalEmployeesCount={totalEmployeesCount}
                />
              )}
            </div>
          </div>
          <div className="flex items-center justify-between mt-2">
            {companySummary.totalCompanyNorm !== null && (
              <div className="flex items-center p-1 bg-blue-50 rounded-md border border-blue-200 text-xs font-semibold text-blue-800 self-start">
                <Calculator className="h-3 w-3 mr-1 text-blue-600" />
                <span>Norma: {companySummary.totalCompanyNorm.toFixed(1)} val.</span>
              </div>
            )}
            <div className="flex items-center space-x-2">
              {canDeleteAllMonthlyEntries && (
                <AlertDialog>
                  <AlertDialogTrigger asChild>
                    <Button variant="destructive" size="sm" disabled={deleteAllMonthlyWorkEntriesMutation.isPending}>
                      {deleteAllMonthlyWorkEntriesMutation.isPending ? (
                        <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                      ) : (
                        <Trash2 className="mr-2 h-4 w-4" />
                      )}
                      Ištrinti mėnesio valandas
                    </Button>
                  </AlertDialogTrigger>
                  <AlertDialogContent>
                    <AlertDialogHeader>
                      <AlertDialogTitle>Ar tikrai norite ištrinti visus šio mėnesio darbo įrašus?</AlertDialogTitle>
                      <AlertDialogDescription>
                        Šis veiksmas negali būti atšauktas. Tai visam laikui ištrins visus darbo įrašus už {format(selectedDate, 'yyyy LLLL', { locale: lt })} mėnesį.
                      </AlertDialogDescription>
                    </AlertDialogHeader>
                    <AlertDialogFooter>
                      <AlertDialogCancel>Atšaukti</AlertDialogCancel>
                      <AlertDialogAction onClick={() => deleteAllMonthlyWorkEntriesMutation.mutate()}>
                        Ištrinti
                      </AlertDialogAction>
                    </AlertDialogFooter>
                  </AlertDialogContent>
                </AlertDialog>
              )}
            </div>
          </div>
        </CardHeader>
        <CardContent className="space-y-6">
          {canViewCompanyStats && (
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-6 gap-4 mb-6">
              <Card className="flex flex-col items-center justify-center p-4 text-center">
                <CardTitle className="text-sm font-medium text-gray-600">Bendrai valandų</CardTitle>
                <div className="flex items-center justify-center space-x-2 mt-2">
                  <div className="text-3xl font-bold text-blue-600">{companySummary.totalCompanyHoursWorked.toFixed(1)}</div>
                  <div className="bg-blue-100 text-blue-600 rounded-full p-2">
                    <Clock className="h-6 w-6" />
                  </div>
                </div >
              </Card>
              <Card className="flex flex-col items-center justify-center p-4 text-center">
                <CardTitle className="text-sm font-medium text-gray-600">Val. be viršvalandžių</CardTitle>
                <div className="flex items-center justify-center space-x-2 mt-2">
                  <div className="text-3xl font-bold text-green-600">{companySummary.totalCompanyHoursWithoutOvertime.toFixed(1)}</div>
                  <div className="bg-green-100 text-green-600 rounded-full p-2">
                    <Clock className="h-6 w-6" />
                  </div>
                </div>
              </Card>
              <Card className="flex flex-col items-center justify-center p-4 text-center">
                <CardTitle className="text-sm font-medium text-gray-600">Viršvalandžiai</CardTitle>
                <div className="flex items-center justify-center space-x-2 mt-2">
                  <div className={cn(
                    "text-3xl font-bold",
                    companySummary.totalCompanyOvertime >= 0 ? 'text-orange-600' : 'text-red-600'
                  )}>
                    {companySummary.totalCompanyOvertime >= 0 ? '+' : ''}{companySummary.totalCompanyOvertime.toFixed(1)}
                  </div>
                  <div className={cn(
                    "rounded-full p-2",
                    companySummary.totalCompanyOvertime >= 0 ? 'bg-orange-100 text-orange-600' : 'bg-red-100 text-red-600'
                  )}>
                    <TrendingUp className="h-6 w-6" />
                  </div>
                </div>
              </Card>
              <Card className="flex flex-col items-center justify-center p-4 text-center">
                <CardTitle className="text-sm font-medium text-gray-600">Atostogos</CardTitle>
                <div className="flex items-center justify-center space-x-2 mt-2">
                  <div className="text-3xl font-bold text-green-600">{totalLeaveDays}</div>
                  <div className="bg-green-100 text-green-600 rounded-full p-2">
                    <FileText className="h-6 w-6" />
                  </div>
                </div>
              </Card>
              <Card className="flex flex-col items-center justify-center p-4 text-center">
                <CardTitle className="text-sm font-medium text-gray-600">Darbuotojai</CardTitle>
                <div className="flex items-center justify-center space-x-2 mt-2">
                  <div className="text-3xl font-bold text-purple-600">{totalEmployeesCount}</div>
                  <div className="bg-purple-100 text-purple-600 rounded-full p-2">
                    <Users className="h-6 w-6" />
                  </div>
                </div>
              </Card>
              <Card className="flex flex-col items-center justify-center p-4 text-center">
                <CardTitle className="text-sm font-medium text-gray-600">Išmoka</CardTitle>
                <div className="flex items-center justify-center space-x-2 mt-2">
                  <div className={cn(
                    "text-3xl font-bold",
                    companySummary.hasUnspecifiedRates ? 'text-red-600' : 'text-indigo-600'
                  )}>
                    {companySummary.hasUnspecifiedRates ? 'Nenurodyta' : `${companySummary.totalCompanyPayment?.toFixed(0) || '0'} €`}
                  </div>
                  <div className={cn(
                    "rounded-full p-2",
                    companySummary.hasUnspecifiedRates ? 'bg-red-100 text-red-600' : 'bg-indigo-100 text-indigo-600'
                  )}>
                    <Banknote className="h-6 w-6" />
                  </div>
                </div>
                {companySummary.hasUnspecifiedRates && (
                  <p className="text-xs text-red-500 mt-1">Kai kuriems darbuotojams nenurodytas tarifas.</p>
                )}
              </Card>
            </div>
          )}

          <h3 className="text-2xl font-bold text-gray-800 mb-4">Darbuotojų apžvalga</h3>
          {canViewCompanyStats && (
            <div className="relative mb-4">
              <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
              <Input
                placeholder="Ieškoti darbuotojų..."
                value={searchTerm}
                onChange={(e) => setSearchTerm(e.target.value)}
                className="pl-9"
              />
            </div>
          )}

          {effectiveProfile?.role !== 'employee' ? (
            activeEmployees.length === 0 && settledEmployeesList.length === 0 ? (
              <p className="text-gray-600 text-center py-8">Nėra darbuotojų, kurių statistiką būtų galima parodyti.</p>
            ) : (
              <div className="grid grid-cols-1 lg:grid-cols-3 gap-8">
                <div className="lg:col-span-2">
                  <h4 className="text-xl font-semibold text-gray-800 mb-4">Aktyvūs darbuotojai</h4>
                  {activeEmployees.length === 0 ? (
                    <p className="text-gray-600 text-center py-8">Nėra aktyvių darbuotojų.</p>
                  ) : (
                    <div className="overflow-x-auto">
                      <Table>
                        <TableHeader>
                          <TableRow>
                            <TableHead>Darbuotojas</TableHead>
                            <TableHead className="text-right">Val. be viršval.</TableHead>
                            <TableHead className="text-right">Viršval.</TableHead>
                            <TableHead className="text-right">Viso val.</TableHead>
                            <TableHead className="text-right">Val. (su viršval.)</TableHead>
                            <TableHead className="text-right">Apmokėjimas</TableHead>
                            <TableHead className="text-right">Atostogos</TableHead>
                            <TableHead className="text-right">Liga</TableHead>
                            {canMarkAsSettled && <TableHead className="text-right">Atsiskaityta</TableHead>}
                          </TableRow>
                        </TableHeader>
                        <TableBody>
                          {activeEmployees.map((employee: Profile) => {
                            const { totalHoursWorked, overtime, leaveDays, paidLeaveDays, absenceDays, hoursWithoutOvertime, paymentForTotalHours, hasLeaveDays, allLeaveDaysPaid } = calculateEmployeeSummary(employee);
                            return (
                              <TableRow key={employee.id}>
                                <TableCell className="font-medium">{employee.first_name} {employee.last_name}</TableCell>
                                <TableCell className="text-right">{hoursWithoutOvertime.toFixed(1)} val.</TableCell>
                                <TableCell className={cn(
                                  "text-right",
                                  overtime >= 0 ? 'text-green-600' : 'text-red-600'
                                )}>
                                  {overtime.toFixed(1)} val.
                                </TableCell>
                                <TableCell className="text-right">{totalHoursWorked.toFixed(1)} val.</TableCell>
                                <TableCell className="text-right">
                                  {(hoursWithoutOvertime + (overtime * 1.5)).toFixed(2)} val.
                                </TableCell>
                                <TableCell className="text-right">
                                  {paymentForTotalHours !== null ? `${paymentForTotalHours.toFixed(2)} €` : 'Nenurodyta'}
                                </TableCell>
                                <TableCell className="text-right">
                                  <div className="flex items-center justify-end gap-2">
                                    <span>{leaveDays}</span>
                                    {paidLeaveDays > 0 && <Euro className="h-4 w-4 text-green-600" />}
                                    {canManageLeave && hasLeaveDays && (
                                      <Checkbox
                                        checked={allLeaveDaysPaid}
                                        onCheckedChange={(checked: boolean) => handleToggleAllPaidLeave(employee.id, checked)}
                                        disabled={updateAllLeaveEntriesMutation.isPending}
                                      />
                                    )}
                                  </div>
                                </TableCell>
                                <TableCell className="text-right">{absenceDays}</TableCell>
                                {canMarkAsSettled && (
                                  <TableCell className="text-right">
                                    <Checkbox
                                      checked={settledEmployees.has(employee.id)}
                                      onCheckedChange={(checked: boolean) => handleToggleSettled(employee.id, checked)}
                                    />
                                  </TableCell>
                                )}
                              </TableRow>
                            );
                          })}
                        </TableBody>
                      </Table>
                    </div>
                  )}
                </div>

                <div className="lg:col-span-1">
                  <h4 className="text-xl font-semibold text-gray-800 mb-4">Atsiskaityta</h4>
                  {settledEmployeesList.length === 0 ? (
                    <p className="text-gray-600 text-center py-8">Nėra atsiskaitytų darbuotojų.</p>
                  ) : (
                    <div className="overflow-x-auto">
                      <Table>
                        <TableHeader>
                          <TableRow>
                            <TableHead>Darbuotojas</TableHead>
                            {canMarkAsSettled && <TableHead className="text-right">Grąžinti</TableHead>}
                          </TableRow>
                        </TableHeader>
                        <TableBody>
                          {settledEmployeesList.map((employee: Profile) => (
                            <TableRow key={employee.id}>
                              <TableCell className="font-medium">{employee.first_name} {employee.last_name}</TableCell>
                              {canMarkAsSettled && (
                                <TableCell className="text-right">
                                  <Checkbox
                                    checked={settledEmployees.has(employee.id)}
                                    onCheckedChange={(checked: boolean) => handleToggleSettled(employee.id, checked)}
                                  />
                                </TableCell>
                              )}
                            </TableRow>
                          ))}
                        </TableBody>
                      </Table>
                    </div>
                  )}
                </div>
              </div>
            )
          ) : (
            <div className="overflow-x-auto">
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Darbuotojas</TableHead>
                    <TableHead className="text-right">Val. be viršval.</TableHead>
                    <TableHead className="text-right">Viršval.</TableHead>
                    <TableHead className="text-right">Viso val.</TableHead>
                    <TableHead className="text-right">Val. (su viršval.)</TableHead>
                    <TableHead className="text-right">Apmokėjimas</TableHead>
                    <TableHead className="text-right">Atostogos</TableHead>
                    <TableHead className="text-right">Liga</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {filteredEmployees.map((employee: Profile) => {
                    const { totalHoursWorked, overtime, leaveDays, paidLeaveDays, absenceDays, hoursWithoutOvertime, paymentForTotalHours } = calculateEmployeeSummary(employee);
                    return (
                      <TableRow key={employee.id}>
                        <TableCell className="font-medium">{employee.first_name} {employee.last_name}</TableCell>
                        <TableCell className="text-right">{hoursWithoutOvertime.toFixed(1)} val.</TableCell>
                        <TableCell className={cn(
                          "text-right",
                          overtime >= 0 ? 'text-green-600' : 'text-red-600'
                        )}>
                          {overtime.toFixed(1)} val.
                        </TableCell>
                        <TableCell className="text-right">{totalHoursWorked.toFixed(1)} val.</TableCell>
                        <TableCell className="text-right">
                          {(hoursWithoutOvertime + (overtime * 1.5)).toFixed(2)} val.
                        </TableCell>
                        <TableCell className="text-right">
                          {paymentForTotalHours !== null ? `${paymentForTotalHours.toFixed(2)} €` : 'Nenurodyta'}
                        </TableCell>
                        <TableCell className="text-right">
                          <div className="flex items-center justify-end gap-2">
                            <span>{leaveDays}</span>
                            {paidLeaveDays > 0 && <Euro className="h-4 w-4 text-green-600" />}
                          </div>
                        </TableCell>
                        <TableCell className="text-right">{absenceDays}</TableCell>
                      </TableRow>
                    );
                  })}
                </TableBody>
              </Table>
            </div>
          )}
        </CardContent>
      </Card>

      <AlertDialog open={showLeaveWarningDialog} onOpenChange={setShowLeaveWarningDialog}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Dėmesio: Nepakanka apmokamų atostogų dienų!</AlertDialogTitle>
            <AlertDialogDescription>
              Darbuotojas {employeeForWarning?.firstName} {employeeForWarning?.lastName} neturi likusių apmokamų atostogų dienų.
              Pažymėjus šias dienas kaip apmokėtas, darbuotojo atostogų likutis taps neigiamas.
              Ar tikrai norite tęsti?
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel onClick={() => {
              setShowLeaveWarningDialog(false);
              setEmployeeForWarning(null);
              queryClient.invalidateQueries({ queryKey: ['leaveAbsenceWorkEntries'] });
            }}>Atšaukti</AlertDialogCancel>
            <AlertDialogAction onClick={handleConfirmLeaveWarning}>
              Tęsti
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
};

export default Statistics;