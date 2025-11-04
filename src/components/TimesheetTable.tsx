import React, { useState, useCallback, useRef, useEffect, useMemo } from 'react';
import { format, startOfMonth, endOfMonth, eachDayOfInterval, isSameDay, parseISO, isWeekend } from 'date-fns';
import { lt } from 'date-fns/locale';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import { Loader2, Eye } from 'lucide-react';
import { Profile, Project, WorkEntry, Company } from '@/types/supabase';
import { cn, isPublicHoliday } from '@/lib/utils';
import WorkEntryForm, { WorkEntryFormValues } from './WorkEntryForm';
import { showError } from '@/utils/toast';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table';
import { Button } from '@/components/ui/button';


// Pagalbinė funkcija darbo dienoms skaičiuoti
const calculateWorkingDays = (date: Date) => {
  const days = eachDayOfInterval({
    start: startOfMonth(date),
    end: endOfMonth(date),
  });
  return days.filter(day => !isWeekend(day)).length;
};

interface TimesheetTableProps {
  employees: Profile[];
  projects: Project[];
  workEntries: WorkEntry[];
  currentDate: Date;
  setCurrentDate: (date: Date) => void;
  currentUserProfile: Profile | null;
  onSaveEntry: (entriesToSave: { values: WorkEntryFormValues; date: Date }[], userId: string) => Promise<void>;
  onDeleteEntry: (entryId: string) => Promise<void>;
  isSaving: boolean;
  isDeleting: boolean;
  isLoading: boolean;
  currentMonthCompanyNorm: number | null;
  showMissingHoursOnly: boolean;
  missingDaysThreshold: number;
  onViewEmployeeDetails: (employee: Profile) => void;
  canViewEmployeeDetails: boolean;
  companyWorkHourEntryMode: Company['work_hour_entry_mode'] | null;
}

const TimesheetTable: React.FC<TimesheetTableProps> = ({
  employees,
  projects,
  workEntries,
  currentDate,
  // setCurrentDate, // Removed as it's not used directly here
  currentUserProfile,
  onSaveEntry,
  onDeleteEntry,
  isSaving,
  isDeleting,
  isLoading,
  currentMonthCompanyNorm,
  // showMissingHoursOnly, // Removed as filtering is now server-side
  // missingDaysThreshold, // Removed as filtering is now server-side
  onViewEmployeeDetails,
  canViewEmployeeDetails,
  companyWorkHourEntryMode,
}) => {
  const [activeCell, setActiveCell] = useState<{ userId: string; date: Date; entry?: WorkEntry } | null>(null);
  const [isPopoverOpen, setIsPopoverOpen] = useState(false);
  const triggerRef = useRef<HTMLButtonElement | null>(null);

  const daysInMonth = useMemo(() => {
    return eachDayOfInterval({
      start: startOfMonth(currentDate),
      end: endOfMonth(currentDate),
    });
  }, [currentDate]);

  const getWorkEntryForDay = (userId: string, date: Date): WorkEntry | undefined => {
    return workEntries.find(
      (entry) => entry.user_id === userId && isSameDay(parseISO(entry.date), date)
    );
  };

  // `employees` prop is now already filtered and paginated from the server.
  // No need for `employeesWithMissingDays` or `filteredAndSortedEmployees` here.
  const displayedEmployees = employees;


  const handleCellClick = (userId: string, date: Date, event: React.MouseEvent<HTMLButtonElement>) => {
    console.log('handleCellClick called for userId:', userId, 'date:', format(date, 'yyyy-MM-dd'));
    if (!currentUserProfile) {
      console.error('handleCellClick: currentUserProfile is null');
      return;
    }

    const canEditAll = currentUserProfile.role === 'admin' || currentUserProfile.role === 'manager';
    const canEditOwn = currentUserProfile.role === 'employee' && userId === currentUserProfile.id;

    console.log(`  Inside handleCellClick: Current User Role=${currentUserProfile.role}, Employee ID=${userId}, Current User ID=${currentUserProfile.id}`);
    console.log(`  Can Edit All=${canEditAll}, Can Edit Own=${canEditOwn}`);

    if (!canEditAll && !canEditOwn) {
      showError('Jūs neturite leidimo redaguoti šio darbuotojo įrašų.');
      console.log('  Permission denied.');
      return;
    }

    setActiveCell({ userId, date, entry: getWorkEntryForDay(userId, date) });
    setIsPopoverOpen(true);
    triggerRef.current = event.currentTarget;
    console.log('  Active cell set, popover should open.');
  };

  const handlePopoverClose = () => {
    console.log('handlePopoverClose called.');
    setActiveCell(null);
    setIsPopoverOpen(false);
    triggerRef.current = null;
  };

  useEffect(() => {
    if (isPopoverOpen && triggerRef.current) {
      triggerRef.current.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
    }
  }, [isPopoverOpen]);

  const handleSave = async (entriesToSave: { values: WorkEntryFormValues; date: Date }[]) => {
    if (!activeCell) return;
    await onSaveEntry(entriesToSave, activeCell.userId);
    handlePopoverClose();
  };

  const handleDelete = async () => {
    if (!activeCell?.entry) return;
    await onDeleteEntry(activeCell.entry.id);
    handlePopoverClose();
  };

  const getEntryDisplayValue = (entry: WorkEntry | undefined) => {
    if (!entry) return '-';
    switch (entry.entry_type) {
      case 'hours':
        if (entry.entry_mode_at_creation === 'manual_entry' && entry.start_time && entry.end_time) {
          return `${entry.start_time}-${entry.end_time}`;
        }
        return entry.hours !== null ? entry.hours.toString() : '-';
      case 'leave':
        return 'A';
      case 'absence':
        return 'L';
      case 'no_show':
        return 'N';
      default:
        return '-';
    }
  };

  const calculateEmployeeSummary = useCallback((
    employee: Profile,
    allWorkEntries: WorkEntry[],
    baseCompanyNorm: number | null,
    currentMonthDate: Date
  ) => {
    const employeeWorkEntries = allWorkEntries.filter(entry => entry.user_id === employee.id);
    const totalHoursWorked = employeeWorkEntries
      .filter(entry => entry.entry_type === 'hours')
      .reduce((sum, entry) => sum + (entry.hours || 0), 0);

    const monthStart = startOfMonth(currentMonthDate);
    const monthEnd = endOfMonth(currentMonthDate);

    const leaveAbsenceEntries = employeeWorkEntries.filter(
      (entry) =>
        (entry.entry_type === 'leave' || entry.entry_type === 'absence') &&
        parseISO(entry.date) >= monthStart &&
        parseISO(entry.date) <= monthEnd
    );

    const leaveDays = leaveAbsenceEntries.filter(entry => entry.entry_type === 'leave').length;
    const absenceDays = leaveAbsenceEntries.filter(entry => entry.entry_type === 'absence').length;

    const effectiveBaseNormHours = baseCompanyNorm !== null ? baseCompanyNorm : (calculateWorkingDays(currentMonthDate) * 8);
    
    let adjustedNorm = Math.max(0, effectiveBaseNormHours - ((leaveDays + absenceDays) * 8));

    const overtime = Math.max(0, totalHoursWorked - adjustedNorm);
    return { totalHoursWorked, overtime: overtime, adjustedNorm: adjustedNorm };
  }, [workEntries, currentDate]);

  if (isLoading) {
    return (
      <div className="flex items-center justify-center min-h-[200px]">
        <Loader2 className="h-8 w-8 animate-spin text-blue-600 mr-2" />
        <p className="text-lg text-gray-600">Kraunami darbo valandų duomenys...</p>
      </div>
    );
  }

  if (displayedEmployees.length === 0) {
    return (
      <p className="text-gray-600 text-center py-8">Nėra darbuotojų, atitinkančių paieškos ir filtro kriterijus.</p>
    );
  }

  return (
    <div className="overflow-x-auto">
      <Table>
        <TableHeader className="sticky top-0 z-30 bg-white">
          <TableRow>
            <TableHead className="sticky left-0 bg-white z-20 w-[200px]">Darbuotojas</TableHead>
            {daysInMonth.map((day, index) => (
              <TableHead key={index} className={cn(
                "text-center",
                (isWeekend(day) || isPublicHoliday(day)) && "bg-red-50/50 text-red-600"
              )}>
                <div className="flex flex-col items-center">
                  <span>{format(day, 'd')}</span>
                  <span className="text-xs text-muted-foreground">{format(day, 'EEE', { locale: lt })}</span>
                </div>
              </TableHead>
            ))}
            <TableHead className="text-center sticky right-0 bg-white z-20 w-[120px]">Valandos be viršvalandžių</TableHead>
            <TableHead className="text-center sticky right-0 bg-white z-20 w-[120px]">Viršvalandžiai</TableHead>
            <TableHead className="text-center sticky right-0 bg-white z-20 w-[120px]">Išdirbtos valandos</TableHead>
            {canViewEmployeeDetails && <TableHead className="text-center sticky right-0 bg-white z-20 w-[80px]">Veiksmai</TableHead>}
          </TableRow>
        </TableHeader>
        <TableBody>
          {displayedEmployees.map((employee) => {
            const { totalHoursWorked, overtime, adjustedNorm } = calculateEmployeeSummary(employee, workEntries, currentMonthCompanyNorm, currentDate);
            const hoursWithoutOvertime = Math.min(totalHoursWorked, adjustedNorm);

            return (
              <React.Fragment key={employee.id}>
                <TableRow className="border-b border-gray-200">
                  <TableCell className="sticky left-0 bg-white z-10 font-medium text-gray-900 align-middle py-2">
                    {employee.first_name} {employee.last_name}
                  </TableCell>
                  {daysInMonth.map((day, index) => {
                    const entry = getWorkEntryForDay(employee.id, day);
                    const isWeekendDay = isWeekend(day);
                    const isHoliday = isPublicHoliday(day);
                    const isToday = isSameDay(day, new Date());
                    const canEditCell = (currentUserProfile?.role === 'admin' || currentUserProfile?.role === 'manager') ||
                                        (currentUserProfile?.role === 'employee' && employee.id === currentUserProfile.id);

                    const isHoursFilled = entry?.entry_type === 'hours' && entry.hours !== null && entry.hours > 0;
                    const isLeaveAbsenceNoShow = entry?.entry_type === 'leave' || entry?.entry_type === 'absence' || entry?.entry_type === 'no_show';
                    const isEntryEmptyOrNonHours = !entry || (entry?.entry_type === 'hours' && (entry.hours === null || entry.hours === 0));


                    return (
                      <TableCell
                        key={index}
                        className={cn(
                          "text-center p-0 border-l border-r",
                          (isHoursFilled || isLeaveAbsenceNoShow) && "bg-green-50",
                          isEntryEmptyOrNonHours && !isLeaveAbsenceNoShow && "bg-yellow-50",
                          (isWeekendDay || isHoliday) && "bg-red-50/50",
                          isToday && "bg-blue-50/50"
                        )}
                      >
                        <Popover open={isPopoverOpen && activeCell?.userId === employee.id && isSameDay(activeCell.date, day)} onOpenChange={setIsPopoverOpen}>
                          <PopoverTrigger asChild>
                            <Button
                              variant="ghost"
                              className={cn(
                                "w-full h-12 rounded-none text-base font-semibold",
                                entry?.entry_type === 'leave' && 'text-green-600',
                                (entry?.entry_type === 'absence' || entry?.entry_type === 'no_show') && 'text-red-600',
                                !entry && "text-gray-400",
                                !canEditCell && "cursor-default opacity-70"
                              )}
                              onClick={(e) => canEditCell && handleCellClick(employee.id, day, e)}
                              disabled={!canEditCell}
                            >
                              {getEntryDisplayValue(entry)}
                            </Button>
                          </PopoverTrigger>
                          {canEditCell && activeCell && (
                            <PopoverContent side="bottom" className="w-full max-w-xs sm:max-w-sm p-4 max-h-[80vh] overflow-y-auto">
                              <WorkEntryForm
                                initialData={activeCell.entry}
                                onSave={handleSave}
                                onCancel={handlePopoverClose}
                                onDelete={handleDelete}
                                projects={projects}
                                isSubmitting={isSaving || isDeleting}
                                activeCellDate={activeCell.date}
                                isWeekendDay={isWeekendDay}
                                isPublicHoliday={isHoliday}
                                companyWorkHourEntryMode={companyWorkHourEntryMode}
                              />
                            </PopoverContent>
                          )}
                        </Popover>
                      </TableCell>
                    );
                  })}
                  <TableCell className="sticky right-0 bg-white z-10 font-bold text-lg text-center align-middle py-2 w-[120px]">
                    {hoursWithoutOvertime.toFixed(1)}
                  </TableCell>
                  <TableCell className={cn(
                    "sticky right-0 bg-white z-10 font-bold text-lg text-center align-middle py-2 w-[120px]",
                    overtime > 0 ? 'text-green-600' : 'text-gray-800'
                  )}>
                    {overtime.toFixed(1)}
                  </TableCell>
                  <TableCell className="sticky right-0 bg-white z-10 font-bold text-lg text-center align-middle py-2 w-[120px]">
                    {totalHoursWorked.toFixed(1)}
                  </TableCell>
                  {canViewEmployeeDetails && (
                    <TableCell className="sticky right-0 bg-white z-10 text-center align-middle py-2 w-[80px]">
                      <Button variant="outline" size="sm" onClick={() => onViewEmployeeDetails(employee)}>
                        <Eye className="h-4 w-4" />
                      </Button>
                    </TableCell>
                  )}
                </TableRow>

                <TableRow>
                  <TableCell className="sticky left-0 bg-white z-10 text-sm text-muted-foreground align-middle py-2">
                    Objektai
                  </TableCell>
                  {daysInMonth.map((day, index) => {
                    const entry = getWorkEntryForDay(employee.id, day);
                    const isWeekendDay = isWeekend(day);
                    const isHoliday = isPublicHoliday(day);
                    const isToday = isSameDay(day, new Date());

                    const isHoursFilled = entry?.entry_type === 'hours' && entry.hours !== null && entry.hours > 0;
                    const isLeaveAbsenceNoShow = entry?.entry_type === 'leave' || entry?.entry_type === 'absence' || entry?.entry_type === 'no_show';
                    const isEntryEmptyOrNonHours = !entry || (entry?.entry_type === 'hours' && (entry.hours === null || entry.hours === 0));

                    return (
                      <TableCell
                        key={index}
                        className={cn(
                          "text-center text-xs text-muted-foreground p-2 border-l border-r",
                          (isHoursFilled || isLeaveAbsenceNoShow) && "bg-green-50",
                          isEntryEmptyOrNonHours && !isLeaveAbsenceNoShow && "bg-yellow-50",
                          (isWeekendDay || isHoliday) && "bg-red-50/50",
                          isToday && "bg-blue-50/50"
                        )}
                      >
                        {entry?.project_id === null && entry?.description
                          ? entry.description
                          : entry?.projects?.name || '-'}
                      </TableCell>
                    );
                  })}
                  <TableCell className="sticky right-0 bg-white z-10 text-center align-middle py-2 w-[120px]">
                  </TableCell>
                  <TableCell className="sticky right-0 bg-white z-10 text-center align-middle py-2 w-[120px]">
                  </TableCell>
                  <TableCell className="sticky right-0 bg-white z-10 text-center align-middle py-2 w-[120px]">
                  </TableCell>
                  {canViewEmployeeDetails && (
                    <TableCell className="sticky right-0 bg-white z-10 text-center align-middle py-2 w-[80px]">
                    </TableCell>
                  )}
                </TableRow>
              </React.Fragment>
            );
          })}
        </TableBody>
      </Table>
    </div>
  );
};

export default TimesheetTable;