import React, { useMemo, useState, useEffect } from 'react';
import { Profile, Company, WorkEntry } from '@/types/supabase';
import { format, parseISO, intervalToDuration, addMonths, startOfMonth, isBefore, isSameDay, eachDayOfInterval, isWeekend } from 'date-fns';
import { lt } from 'date-fns/locale';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Label } from '@/components/ui/label';
import { cn, isPublicHoliday } from '@/lib/utils';
import { Input } from '@/components/ui/input';
import { Button } from '@/components/ui/button';
import { Loader2, Save } from 'lucide-react';
import { useSupabase } from '@/components/SessionContextProvider';
import { showError, showSuccess } from '@/utils/toast';

interface EmployeeLeaveDetailsProps {
  employee: Profile;
  company: Company | null; // Company details are needed for annual_leave_days_norm
  workEntries: WorkEntry[]; // All work entries for this employee
  onProfileUpdate: () => void; // Callback to refresh parent data
}

// Helper to calculate work tenure
const calculateWorkTenure = (startDateString: string): string => {
  const startDate = parseISO(startDateString);
  const now = new Date();
  const duration = intervalToDuration({ start: startDate, end: now });

  let tenure = '';
  if (duration.years && duration.years > 0) {
    tenure += `${duration.years} m. `;
  }
  if (duration.months && duration.months > 0) {
    tenure += `${duration.months} mėn. `;
  }
  if (duration.days && duration.days > 0) {
    tenure += `${duration.days} d.`;
  }
  return tenure.trim() || 'Mažiau nei 1 d.';
};

// Helper to get the accrual stop date based on consecutive absence/no_show
const getAccrualStopInfo = (employee: Profile, workEntries: WorkEntry[]): { type: 'absence' | 'no_show' | null, startDate: Date | null, endDate: Date | null } => {
  if (!employee.start_date) return { type: null, startDate: null, endDate: null };

  const sortedEntries = [...workEntries].sort((a, b) => parseISO(a.date).getTime() - parseISO(b.date).getTime());
  const today = new Date();

  let consecutiveAbsenceWorkingDays = 0;
  let consecutiveNoShowWorkingDays = 0;
  let currentBlockStartDate: Date | null = null;
  let currentBlockType: 'absence' | 'no_show' | null = null;

  const allDaysInPeriod = eachDayOfInterval({
    start: parseISO(employee.start_date),
    end: today
  });

  for (const day of allDaysInPeriod) {
    const isWorkingDay = !isWeekend(day) && !isPublicHoliday(day);
    if (!isWorkingDay) {
      // Reset consecutive counts if it's not a working day, as accrual stop is based on working days
      consecutiveAbsenceWorkingDays = 0;
      consecutiveNoShowWorkingDays = 0;
      currentBlockType = null;
      currentBlockStartDate = null;
      continue;
    }

    const entryForDay = sortedEntries.find(e => isSameDay(parseISO(e.date), day));
    const isAbsence = entryForDay?.entry_type === 'absence';
    const isNoShow = entryForDay?.entry_type === 'no_show';

    if (isAbsence) {
      if (currentBlockType !== 'absence') {
        consecutiveAbsenceWorkingDays = 0;
        currentBlockStartDate = day;
      }
      consecutiveAbsenceWorkingDays++;
      consecutiveNoShowWorkingDays = 0; // Reset other counter
      currentBlockType = 'absence';
    } else if (isNoShow) {
      if (currentBlockType !== 'no_show') {
        consecutiveNoShowWorkingDays = 0;
        currentBlockStartDate = day;
      }
      consecutiveNoShowWorkingDays++;
      consecutiveAbsenceWorkingDays = 0; // Reset other counter
      currentBlockType = 'no_show';
    } else {
      consecutiveAbsenceWorkingDays = 0;
      consecutiveNoShowWorkingDays = 0;
      currentBlockType = null;
      currentBlockStartDate = null;
    }

    if (consecutiveAbsenceWorkingDays >= 30 && currentBlockType === 'absence') {
      return { type: 'absence', startDate: currentBlockStartDate, endDate: day };
    }
    if (consecutiveNoShowWorkingDays >= 30 && currentBlockType === 'no_show') {
      return { type: 'no_show', startDate: currentBlockStartDate, endDate: day };
    }
  }

  return { type: null, startDate: null, endDate: null };
};


const EmployeeLeaveDetails: React.FC<EmployeeLeaveDetailsProps> = ({ employee, company, workEntries, onProfileUpdate }) => {
  const { supabase, profile: loggedInUserProfile } = useSupabase();
  const [editableAnnualLeaveNorm, setEditableAnnualLeaveNorm] = useState<string>(employee.annual_leave_days.toString());
  const [isSavingNorm, setIsSavingNorm] = useState(false);

  useEffect(() => {
    setEditableAnnualLeaveNorm(employee.annual_leave_days.toString());
  }, [employee.annual_leave_days]);

  const annualLeaveNorm = parseFloat(editableAnnualLeaveNorm) || 0; // Use the editable value for calculations
  const accrualRatePerMonth = annualLeaveNorm / 12;
  const maxAccrual = company?.workweek_type === 6 ? 36 : 30; // Max 30 days for 5-day, 36 for 6-day workweek

  const workTenure = useMemo(() => {
    if (!employee.start_date) return 'Nenurodyta';
    return calculateWorkTenure(employee.start_date);
  }, [employee.start_date]);

  const accrualStopInfo = useMemo(() => {
    return getAccrualStopInfo(employee, workEntries);
  }, [employee, workEntries]);

  const leaveStatus = useMemo(() => {
    if (accrualStopInfo.type === 'absence') {
      return 'Sustabdyta';
    }
    if (accrualStopInfo.type === 'no_show') {
      return 'Nekaupiamos';
    }
    return 'Kaupiamos';
  }, [accrualStopInfo]);

  const calculatedAccruedLeave = useMemo(() => {
    if (!employee.start_date) return 0;

    let totalAccrued = 0;
    let iterMonth = startOfMonth(parseISO(employee.start_date));
    const today = new Date();
    const currentMonthStart = startOfMonth(today);

    while (isBefore(iterMonth, currentMonthStart) || isSameDay(iterMonth, currentMonthStart)) {
      // Check if this month falls within an accrual stop period
      let shouldAccrueThisMonth = true;
      if (accrualStopInfo.type && accrualStopInfo.startDate && accrualStopInfo.endDate) {
        const monthEnd = addMonths(iterMonth, 1); // End of current iteration month
        // If the accrual stop period starts before or during this month, and ends after or during this month
        if (
            (isBefore(accrualStopInfo.startDate, monthEnd) || isSameDay(accrualStopInfo.startDate, monthEnd)) &&
            (isBefore(iterMonth, accrualStopInfo.endDate) || isSameDay(iterMonth, accrualStopInfo.endDate))
        ) {
            shouldAccrueThisMonth = false;
        }
      }

      if (shouldAccrueThisMonth) {
        totalAccrued += accrualRatePerMonth;
      }
      iterMonth = addMonths(iterMonth, 1);
    }
    return Math.min(totalAccrued, maxAccrual);
  }, [employee.start_date, accrualRatePerMonth, maxAccrual, accrualStopInfo]);

  const usedLeave = useMemo(() => {
    return workEntries.filter(entry => entry.entry_type === 'leave').length;
  }, [workEntries]);

  const remainingLeave = useMemo(() => {
    return calculatedAccruedLeave - usedLeave;
  }, [calculatedAccruedLeave, usedLeave]);

  const handleSaveAnnualLeaveNorm = async () => {
    const parsedNorm = parseInt(editableAnnualLeaveNorm);
    if (isNaN(parsedNorm) || parsedNorm < 0) {
      showError('Metinė atostogų norma turi būti teigiamas skaičius.');
      return;
    }

    if (!loggedInUserProfile || (loggedInUserProfile.role !== 'admin' && loggedInUserProfile.role !== 'manager')) {
      showError('Jūs neturite teisių keisti atostogų normos.');
      return;
    }

    setIsSavingNorm(true);
    const { error } = await supabase
      .from('profiles')
      .update({ annual_leave_days: parsedNorm })
      .eq('id', employee.id);

    if (error) {
      console.error('Error updating annual leave norm:', error);
      showError(error);
    } else {
      showSuccess('Metinė atostogų norma sėkmingai atnaujinta!');
      onProfileUpdate(); // Refresh data in parent component
    }
    setIsSavingNorm(false);
  };

  const canEditAnnualLeaveNorm = loggedInUserProfile && (loggedInUserProfile.role === 'admin' || loggedInUserProfile.role === 'manager');

  return (
    <Card className="border-none shadow-none">
      <CardHeader>
        <CardTitle className="text-2xl font-bold text-gray-800">Atostogų informacija</CardTitle>
      </CardHeader>
      <CardContent className="grid grid-cols-1 md:grid-cols-2 gap-4">
        <div>
          <Label className="text-gray-700">Darbo pradžios data:</Label>
          <p className="text-lg font-medium text-gray-900">
            {employee.start_date ? format(parseISO(employee.start_date), 'yyyy-MM-dd', { locale: lt }) : 'Nenurodyta'}
          </p>
        </div>
        <div>
          <Label className="text-gray-700">Darbo stažas:</Label>
          <p className="text-lg font-medium text-gray-900">{workTenure}</p>
        </div>
        <div>
          <Label htmlFor="annual-leave-norm" className="text-gray-700">Metinių atostogų norma:</Label>
          <div className="flex items-center space-x-2 mt-1">
            <Input
              id="annual-leave-norm"
              type="number"
              min="0"
              value={editableAnnualLeaveNorm}
              onChange={(e) => setEditableAnnualLeaveNorm(e.target.value)}
              placeholder="20"
              className="flex-1"
              disabled={!canEditAnnualLeaveNorm || isSavingNorm}
            />
            {canEditAnnualLeaveNorm && (
              <Button onClick={handleSaveAnnualLeaveNorm} disabled={isSavingNorm}>
                {isSavingNorm ? <Loader2 className="h-4 w-4 animate-spin" /> : <Save className="h-4 w-4" />}
                <span className="sr-only">Išsaugoti</span>
              </Button>
            )}
          </div>
          {!canEditAnnualLeaveNorm && <p className="text-sm text-muted-foreground mt-1">Jūs neturite teisių keisti metinės atostogų normos.</p>}
        </div>
        <div>
          <Label className="text-gray-700">Sukauptos atostogos:</Label>
          <p className="text-lg font-medium text-gray-900">{calculatedAccruedLeave.toFixed(1)} d.</p>
        </div>
        <div>
          <Label className="text-gray-700">Panaudotos atostogos:</Label>
          <p className="text-lg font-medium text-gray-900">{usedLeave} d.</p>
        </div>
        <div>
          <Label className="text-gray-700">Likutis:</Label>
          <p className={cn("text-lg font-bold", remainingLeave < 0 ? 'text-red-600' : 'text-green-600')}>
            {remainingLeave.toFixed(1)} d.
          </p>
        </div>
        <div className="md:col-span-2">
          <Label className="text-gray-700">Statusas:</Label>
          <p className={cn(
            "text-lg font-bold",
            leaveStatus === 'Kaupiamos' && 'text-green-600',
            leaveStatus === 'Sustabdyta' && 'text-yellow-600',
            leaveStatus === 'Nekaupiamos' && 'text-red-600'
          )}>
            {leaveStatus}
          </p>
          {accrualStopInfo.type && accrualStopInfo.startDate && accrualStopInfo.endDate && (
            <p className="text-sm text-muted-foreground mt-1">
              (nuo {format(accrualStopInfo.startDate, 'yyyy-MM-dd', { locale: lt })} iki {format(accrualStopInfo.endDate, 'yyyy-MM-dd', { locale: lt })})
            </p>
          )}
        </div>
      </CardContent>
    </Card>
  );
};

export default EmployeeLeaveDetails;