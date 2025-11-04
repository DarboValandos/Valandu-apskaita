import React, { useEffect, useState, useCallback } from 'react';
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription } from '@/components/ui/dialog';
import { Profile, Company, WorkEntry } from '@/types/supabase';
import { Label } from '@/components/ui/label';
import { useSupabase } from '@/components/SessionContextProvider';
import { Loader2 } from 'lucide-react';
import { showError } from '@/utils/toast';
import EmployeeLeaveDetails from './EmployeeLeaveDetails';
import { format, parseISO } from 'date-fns';
import { lt } from 'date-fns/locale';

interface EmployeeProfileDetailsModalProps {
  isOpen: boolean;
  onClose: () => void;
  employee: Profile | null; // Initial employee data
  companies: Company[]; // Pass all companies to find the relevant one
}

const EmployeeProfileDetailsModal: React.FC<EmployeeProfileDetailsModalProps> = ({ isOpen, onClose, employee, companies }) => {
  const { supabase } = useSupabase();
  const [loadingWorkEntries, setLoadingWorkEntries] = useState(true);
  const [employeeWorkEntries, setEmployeeWorkEntries] = useState<WorkEntry[]>([]);
  const [currentEmployeeData, setCurrentEmployeeData] = useState<Profile | null>(null);
  const [loadingEmployeeData, setLoadingEmployeeData] = useState(true);

  const fetchEmployeeData = useCallback(async (employeeId: string) => {
    setLoadingEmployeeData(true);
    const { data, error } = await supabase
      .from('profiles')
      .select('id, first_name, last_name, email, role, company_id, job_title, created_at, start_date, phone_number, annual_leave_days, remaining_leave_days, individual_weekly_hours_norm, termination_date') // NEW: Select termination_date
      .eq('id', employeeId)
      .single();

    if (error) {
      console.error('Error fetching employee data for modal:', error);
      showError('Nepavyko įkelti darbuotojo profilio detalių.');
      setCurrentEmployeeData(null);
    } else {
      setCurrentEmployeeData(data as Profile);
    }
    setLoadingEmployeeData(false);
  }, [supabase]);

  const fetchWorkEntries = useCallback(async (employeeId: string) => {
    setLoadingWorkEntries(true);
    const { data, error } = await supabase
      .from('work_entries')
      .select('id, user_id, project_id, date, entry_type, hours, description, paid_leave, created_at, updated_at, created_by_user_id, approved, entry_mode_at_creation, start_time, end_time, break_time') // Select all required fields for WorkEntry
      .eq('user_id', employeeId)
      .order('date', { ascending: true });

    if (error) {
      console.error('Error fetching employee work entries:', error);
      showError('Nepavyko įkelti darbuotojo darbo įrašų.');
      setEmployeeWorkEntries([]);
    } else {
      setEmployeeWorkEntries(data || []);
    }
    setLoadingWorkEntries(false);
  }, [supabase]);

  useEffect(() => {
    if (isOpen && employee?.id) {
      fetchEmployeeData(employee.id);
      fetchWorkEntries(employee.id);
    } else {
      setCurrentEmployeeData(null);
      setEmployeeWorkEntries([]);
      // Clear states on close
      setLoadingEmployeeData(true);
      setLoadingWorkEntries(true);
    }
  }, [isOpen, employee?.id, fetchEmployeeData, fetchWorkEntries]);

  const refreshAllData = useCallback(() => {
    if (employee?.id) {
      fetchEmployeeData(employee.id);
      fetchWorkEntries(employee.id);
    }
  }, [employee?.id, fetchEmployeeData, fetchWorkEntries]);

  if (!employee || loadingEmployeeData) {
    return (
      <Dialog open={isOpen} onOpenChange={onClose}>
        <DialogContent className="sm:max-w-[600px] max-h-[90vh] overflow-y-auto">
          <div className="flex items-center justify-center min-h-[200px]">
            <Loader2 className="h-8 w-8 animate-spin text-blue-600 mr-2" />
            <p className="text-lg text-gray-600">Kraunama darbuotojo informacija...</p>
          </div>
        </DialogContent>
      </Dialog>
    );
  }

  const employeeCompany = companies.find(c => c.id === currentEmployeeData?.company_id) || null;

  return (
    <Dialog open={isOpen} onOpenChange={onClose}>
      <DialogContent className="sm:max-w-[600px] max-h-[90vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle>Darbuotojo detalės: {currentEmployeeData?.first_name} {currentEmployeeData?.last_name}</DialogTitle>
          <DialogDescription>
            Peržiūrėkite pasirinkto darbuotojo informaciją ir atostogų balansą.
          </DialogDescription>
        </DialogHeader>
        <div className="grid gap-4 py-4">
          <div className="grid grid-cols-3 items-center gap-4">
            <Label className="text-right">Vardas:</Label>
            <span className="col-span-2 font-medium">{currentEmployeeData?.first_name || '-'}</span>
          </div>
          <div className="grid grid-cols-3 items-center gap-4">
            <Label className="text-right">Pavardė:</Label>
            <span className="col-span-2 font-medium">{currentEmployeeData?.last_name || '-'}</span>
          </div>
          <div className="grid grid-cols-3 items-center gap-4">
            <Label className="text-right">El. paštas:</Label>
            <span className="col-span-2 font-medium">{currentEmployeeData?.email || '-'}</span>
          </div>
          <div className="grid grid-cols-3 items-center gap-4">
            <Label className="text-right">Tel. nr.:</Label>
            <span className="col-span-2 font-medium">{currentEmployeeData?.phone_number || '-'}</span>
          </div>
          <div className="grid grid-cols-3 items-center gap-4">
            <Label className="text-right">Pareigos:</Label>
            <span className="col-span-2 font-medium">{currentEmployeeData?.job_title || '-'}</span>
          </div>
          <div className="grid grid-cols-3 items-center gap-4">
            <Label className="text-right">Įdarbinimo data:</Label>
            <span className="col-span-2 font-medium">{currentEmployeeData?.start_date ? format(parseISO(currentEmployeeData.start_date), 'yyyy-MM-dd', { locale: lt }) : '-'}</span>
          </div>
          <div className="grid grid-cols-3 items-center gap-4">
            <Label className="text-right">Atleidimo data:</Label>
            <span className="col-span-2 font-medium">{currentEmployeeData?.termination_date ? format(parseISO(currentEmployeeData.termination_date), 'yyyy-MM-dd', { locale: lt }) : '-'}</span>
          </div>
        </div>

        {loadingWorkEntries ? (
          <div className="flex items-center justify-center min-h-[100px]">
            <Loader2 className="h-6 w-6 animate-spin text-blue-600 mr-2" />
            <p className="text-gray-600">Kraunami darbo įrašai...</p>
          </div>
        ) : (
          <EmployeeLeaveDetails
            employee={currentEmployeeData as Profile} // Ensure it's not null
            company={employeeCompany ?? null}
            workEntries={employeeWorkEntries}
            onProfileUpdate={refreshAllData} // Pass callback to refresh data
          />
        )}
      </DialogContent>
    </Dialog>
  );
};

export default EmployeeProfileDetailsModal;