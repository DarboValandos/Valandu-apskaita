import React, { useEffect, useState } from 'react';
import { useSupabase } from '@/components/SessionContextProvider';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Loader2, X } from 'lucide-react';
import { showError, showSuccess } from '@/utils/toast';
import { format, parseISO } from 'date-fns';
import { lt } from 'date-fns/locale';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table';
import { Switch } from '@/components/ui/switch';
import { EmployeeSalary, Profile, WorkEntry } from '@/types/supabase';
import { useQueryClient } from '@tanstack/react-query';

interface EmployeeLeaveManagementProps {
  employee: Profile;
  selectedDate: Date; // The month for which to manage leave
  onClose: () => void;
}

const EmployeeLeaveManagement: React.FC<EmployeeLeaveManagementProps> = ({ employee, selectedDate, onClose }) => {
  const { supabase, profile: loggedInUserProfile } = useSupabase();
  const [leaveEntries, setLeaveEntries] = useState<WorkEntry[]>([]);
  const [loading, setLoading] = useState(true);
  const [isUpdating, setIsUpdating] = useState(false);
  const [employeeSalaries, setEmployeeSalaries] = useState<EmployeeSalary[]>([]);
  const queryClient = useQueryClient();

  const fetchLeaveData = async () => {
    setLoading(true);
    const startOfMonth = format(selectedDate, 'yyyy-MM-01');
    const endOfMonth = format(selectedDate, 'yyyy-MM-t'); // 't' for last day of month

    // Fetch leave entries
    const { data: entriesData, error: entriesError } = await supabase
      .from('work_entries')
      .select('*')
      .eq('user_id', employee.id)
      .eq('entry_type', 'leave')
      .gte('date', startOfMonth)
      .lte('date', endOfMonth)
      .order('date', { ascending: true });

    if (entriesError) {
      console.error('Error fetching leave entries:', entriesError);
      showError('Nepavyko įkelti atostogų įrašų.');
      setLeaveEntries([]);
    } else {
      setLeaveEntries(entriesData || []);
    }

    // Fetch employee salaries
    const { data: salariesData, error: salariesError } = await supabase
      .from('employee_salaries')
      .select('*')
      .eq('user_id', employee.id)
      .lte('effective_date', endOfMonth) // Get all salaries effective up to the end of the month
      .order('effective_date', { ascending: false });

    if (salariesError) {
      console.error('Error fetching employee salaries:', salariesError);
      showError('Nepavyko įkelti darbuotojo atlyginimų duomenų.');
      setEmployeeSalaries([]);
    } else {
      setEmployeeSalaries(salariesData || []);
    }

    setLoading(false);
  };

  useEffect(() => {
    fetchLeaveData();
  }, [employee.id, selectedDate, supabase]);

  const getHourlyRateForDate = (date: Date) => {
    const relevantSalaries = employeeSalaries
      .filter(s => parseISO(s.effective_date) <= date)
      .sort((a, b) => parseISO(b.effective_date).getTime() - parseISO(a.effective_date).getTime());

    if (relevantSalaries.length > 0) {
      return relevantSalaries[0].hourly_rate;
    }
    return null;
  };

  const handleTogglePaidLeave = async (entry: WorkEntry, newPaidStatus: boolean) => {
    setIsUpdating(true);
    const { error } = await supabase
      .from('work_entries')
      .update({ paid_leave: newPaidStatus })
      .eq('id', entry.id);

    if (error) {
      console.error('Error updating paid_leave status:', error);
      showError(error);
    } else {
      showSuccess(`Atostogų įrašas sėkmingai atnaujintas!`);
      // Optimistically update UI
      setLeaveEntries(prevEntries =>
        prevEntries.map(e => (e.id === entry.id ? { ...e, paid_leave: newPaidStatus } : e))
      );
      // Invalidate queries to refetch statistics and work entries
      queryClient.invalidateQueries({ queryKey: ['companyWorkEntries'] });
      queryClient.invalidateQueries({ queryKey: ['workEntries', format(selectedDate, 'yyyy-MM')] });
    }
    setIsUpdating(false);
  };

  const canManageLeave = loggedInUserProfile && (loggedInUserProfile.role === 'admin' || loggedInUserProfile.role === 'manager');

  const totalPaidLeaveDays = leaveEntries.filter(entry => entry.paid_leave).length;
  const totalUnpaidLeaveDays = leaveEntries.filter(entry => !entry.paid_leave).length;

  const paymentForPaidLeave = leaveEntries.reduce((sum, entry) => {
    if (entry.paid_leave) {
      const hourlyRate = getHourlyRateForDate(parseISO(entry.date));
      if (hourlyRate !== null) {
        return sum + (8 * hourlyRate); // Assuming 8 hours per leave day
      }
    }
    return sum;
  }, 0);

  if (loading) {
    return (
      <div className="flex items-center justify-center p-8">
        <Loader2 className="h-6 w-6 animate-spin text-blue-600 mr-2" />
        <p className="text-gray-600">Kraunami atostogų įrašai...</p>
      </div>
    );
  }

  return (
    <Card className="border-none shadow-none">
      <CardHeader className="flex flex-row items-center justify-between">
        <CardTitle className="text-2xl font-bold text-gray-800">
          {employee.first_name} {employee.last_name} atostogos ({format(selectedDate, 'yyyy LLLL', { locale: lt })})
        </CardTitle>
        <Button variant="ghost" size="icon" onClick={onClose}>
          <X className="h-5 w-5" />
          <span className="sr-only">Uždaryti</span>
        </Button>
      </CardHeader>
      <CardContent className="space-y-6">
        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
          <div className="p-4 border rounded-md bg-blue-50">
            <p className="text-sm text-blue-800">Viso atostogų dienų:</p>
            <p className="text-2xl font-bold text-blue-900">{leaveEntries.length}</p>
          </div>
          <div className="p-4 border rounded-md bg-green-50">
            <p className="text-sm text-green-800">Apmokėtos atostogos:</p>
            <p className="text-2xl font-bold text-green-900">{totalPaidLeaveDays} d.</p>
          </div>
          <div className="p-4 border rounded-md bg-orange-50">
            <p className="text-sm text-orange-800">Neapmokėtos atostogos:</p>
            <p className="text-2xl font-bold text-orange-900">{totalUnpaidLeaveDays} d.</p>
          </div>
        </div>

        {leaveEntries.length === 0 ? (
          <p className="text-gray-600 text-center py-4">Nėra atostogų įrašų šiam mėnesiui.</p>
        ) : (
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Data</TableHead>
                <TableHead>Aprašymas</TableHead>
                <TableHead className="text-right">Valandinis tarifas</TableHead>
                <TableHead className="text-right">Apmokėjimas už dieną</TableHead>
                {canManageLeave && <TableHead className="w-[100px] text-right">Apmokėta</TableHead>}
              </TableRow>
            </TableHeader>
            <TableBody>
              {leaveEntries.map((entry) => {
                const entryDate = parseISO(entry.date);
                const hourlyRate = getHourlyRateForDate(entryDate);
                const dailyPayment = hourlyRate !== null ? (8 * hourlyRate).toFixed(2) : 'Nenurodyta';

                return (
                  <TableRow key={entry.id}>
                    <TableCell className="font-medium">{format(entryDate, 'yyyy-MM-dd', { locale: lt })}</TableCell>
                    <TableCell>{entry.description || '-'}</TableCell>
                    <TableCell className="text-right">{hourlyRate !== null ? `${hourlyRate.toFixed(2)} €` : '-'}</TableCell>
                    <TableCell className="text-right">{dailyPayment} €</TableCell>
                    {canManageLeave && (
                      <TableCell className="text-right">
                        <Switch
                          checked={entry.paid_leave || false}
                          onCheckedChange={(checked: boolean) => handleTogglePaidLeave(entry, checked)}
                          disabled={isUpdating}
                        />
                      </TableCell>
                    )}
                  </TableRow>
                );
              })}
            </TableBody>
          </Table>
        )}
        <div className="flex justify-end items-center mt-4 p-4 border-t bg-gray-50 rounded-md">
          <p className="text-lg font-semibold text-gray-800">
            Viso apmokėjimų už atostogas: <span className="text-blue-600">{paymentForPaidLeave.toFixed(2)} €</span>
          </p>
        </div>
      </CardContent>
    </Card>
  );
};

export default EmployeeLeaveManagement;