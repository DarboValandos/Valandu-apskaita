import React, { useCallback } from 'react';
import { Button } from '@/components/ui/button';
import { FileDown, Loader2 } from 'lucide-react';
import * as XLSX from 'xlsx';
import { format, startOfMonth, endOfMonth, isWeekend, eachDayOfInterval, parseISO } from 'date-fns';
import { lt } from 'date-fns/locale';
import { Profile, WorkEntry, MonthlyNorm } from '@/types/supabase';
import { useSupabase } from '@/components/SessionContextProvider';
import { showError, showSuccess } from '@/utils/toast';
import { isPublicHoliday } from '@/lib/utils'; // Import isPublicHoliday

interface ExportWorkHoursToExcelProps {
  employees: Profile[];
  workEntries: WorkEntry[];
  monthlyNorms: MonthlyNorm[];
  currentDate: Date;
  isLoading: boolean;
}

// Pagalbinė funkcija darbo dienoms skaičiuoti
const calculateWorkingDays = (date: Date) => {
  const days = eachDayOfInterval({
    start: startOfMonth(date),
    end: endOfMonth(date),
  });
  return days.filter(day => !isWeekend(day) && !isPublicHoliday(day)).length; // Include public holidays in calculation
};

const ExportWorkHoursToExcel: React.FC<ExportWorkHoursToExcelProps> = ({
  employees,
  workEntries,
  monthlyNorms,
  currentDate,
  isLoading,
}) => {
  // effectiveCompanyId nėra tiesiogiai naudojamas šiame komponente, nes calculateEmployeeSummaryForExport naudoja employee.company_id
  useSupabase(); 

  const calculateEmployeeSummaryForExport = useCallback((
    employee: Profile,
    allWorkEntries: WorkEntry[],
    allMonthlyNorms: MonthlyNorm[],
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

    const year = currentMonthDate.getFullYear();
    const month = currentMonthDate.getMonth() + 1;
    const specificMonthlyNorm = allMonthlyNorms.find(
      norm => norm.company_id === employee.company_id && norm.year === year && norm.month === month
    );

    let adjustedNorm = specificMonthlyNorm?.hours_norm || (calculateWorkingDays(currentMonthDate) * 8);
    adjustedNorm = Math.max(0, adjustedNorm - ((leaveDays + absenceDays) * 8));

    const overtime = Math.max(0, totalHoursWorked - adjustedNorm);
    const hoursWithoutOvertime = Math.min(totalHoursWorked, adjustedNorm); // Calculate hours without overtime

    return { totalHoursWorked, overtime, hoursWithoutOvertime };
  }, []);

  const handleExport = () => {
    if (isLoading) {
      showError('Duomenys dar kraunami, palaukite.');
      return;
    }
    if (!employees || employees.length === 0) {
      showError('Nėra darbuotojų duomenų eksportavimui.');
      return;
    }

    // Calculate company-wide summary for the month
    let totalCompanyHoursWorked = 0;
    let totalCompanyOvertime = 0;
    let totalCompanyHoursWithoutOvertime = 0; // NEW: Total for hours without overtime

    employees.forEach(employee => {
      const { totalHoursWorked, overtime, hoursWithoutOvertime } = calculateEmployeeSummaryForExport(employee, workEntries, monthlyNorms, currentDate);
      totalCompanyHoursWorked += totalHoursWorked;
      totalCompanyOvertime += overtime;
      totalCompanyHoursWithoutOvertime += hoursWithoutOvertime; // Accumulate
    });

    const exportData: any[][] = [];

    // First row: Date, Total Hours, Total Overtime, Total Hours Without Overtime
    exportData.push(['Data:', format(currentDate, 'yyyy-MM-dd', { locale: lt })]);
    exportData.push(['Bendros darbo valandos:', totalCompanyHoursWorked.toFixed(1)]);
    exportData.push(['Bendri viršvalandžiai:', totalCompanyOvertime.toFixed(1)]);
    exportData.push(['Bendros valandos be viršvalandžių:', totalCompanyHoursWithoutOvertime.toFixed(1)]); // NEW: Add to summary
    exportData.push([]); // Blank row for separation

    // Employee table headers
    exportData.push(['Darbuotojo vardas', 'Darbuotojo pavardė', 'Valandos be viršvalandžių', 'Viršvalandžiai', 'Viso valandų']); // NEW: Reordered and added column

    // Employee data
    employees.forEach(employee => {
      const { totalHoursWorked, overtime, hoursWithoutOvertime } = calculateEmployeeSummaryForExport(employee, workEntries, monthlyNorms, currentDate);
      exportData.push([
        employee.first_name || '',
        employee.last_name || '',
        hoursWithoutOvertime.toFixed(1), // NEW: Add hours without overtime
        overtime.toFixed(1),
        totalHoursWorked.toFixed(1),
      ]);
    });

    const ws = XLSX.utils.aoa_to_sheet(exportData);

    // Determine the maximum number of columns in the entire dataset
    let maxCols = 0;
    exportData.forEach(row => {
      if (row.length > maxCols) {
        maxCols = row.length;
      }
    });

    // Initialize colWidths array with default width 0
    const colWidths: { wch: number }[] = Array(maxCols).fill(null).map(() => ({ wch: 0 }));

    // Iterate through all rows and all columns to find the maximum width for each column
    exportData.forEach(row => {
      row.forEach((cellValue, colIndex) => {
        if (colIndex < maxCols && cellValue !== undefined && cellValue !== null) { // Ensure colIndex is within bounds
          const cellLength = String(cellValue).length;
          // Add a small padding (e.g., 2 characters) for better readability
          colWidths[colIndex].wch = Math.max(colWidths[colIndex].wch, cellLength + 2);
        }
      });
    });

    ws['!cols'] = colWidths;

    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, 'Darbo Valandos');

    const fileName = `darbo_valandos_${format(new Date(), 'yyyy_MM_dd')}.xlsx`;
    XLSX.writeFile(wb, fileName);
    showSuccess('Darbo valandos sėkmingai eksportuotos į Excel!');
  };

  return (
    <Button onClick={handleExport} disabled={isLoading}>
      {isLoading ? (
        <Loader2 className="mr-2 h-4 w-4 animate-spin" />
      ) : (
        <FileDown className="mr-2 h-4 w-4" />
      )}
      Eksportuoti į Excel
    </Button>
  );
};

export default ExportWorkHoursToExcel;