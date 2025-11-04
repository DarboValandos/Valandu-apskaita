import React from 'react';
import { Button } from '@/components/ui/button';
import { FileDown, Loader2 } from 'lucide-react';
import * as XLSX from 'xlsx';
import { format } from 'date-fns';
import { lt } from 'date-fns/locale';
import { showError, showSuccess } from '@/utils/toast';
import { Profile } from '@/types/supabase';

interface ExportStatisticsToExcelProps {
  employees: Profile[];
  currentDate: Date;
  isLoading: boolean;
  calculateEmployeeSummary: (employee: Profile) => {
    totalHoursWorked: number;
    adjustedNorm: number;
    overtime: number;
    leaveDays: number;
    paidLeaveDays: number;
    absenceDays: number;
    hoursWithoutOvertime: number;
    paymentForTotalHours: number | null;
    hasLeaveDays: boolean;
    allLeaveDaysPaid: boolean;
  };
  companySummary: {
    totalCompanyHoursWorked: number;
    totalCompanyNorm: number;
    totalCompanyOvertime: number;
    totalCompanyHoursWithoutOvertime: number;
    totalCompanyPayment: number | null;
    hasUnspecifiedRates: boolean;
  };
  totalLeaveDays: number;
  totalEmployeesCount: number;
}

const ExportStatisticsToExcel: React.FC<ExportStatisticsToExcelProps> = ({
  employees,
  currentDate,
  isLoading,
  calculateEmployeeSummary,
  companySummary,
  totalLeaveDays,
  totalEmployeesCount,
}) => {
  const handleExport = () => {
    if (isLoading) {
      showError('Duomenys dar kraunami, palaukite.');
      return;
    }
    if (!employees || employees.length === 0) {
      showError('Nėra darbuotojų duomenų eksportavimui.');
      return;
    }

    const exportData: any[][] = [];

    // Company-wide summary
    exportData.push([`Mėnesio statistika: ${format(currentDate, 'yyyy LLLL', { locale: lt })}`]);
    exportData.push(['Bendros darbo valandos:', companySummary.totalCompanyHoursWorked.toFixed(1)]);
    exportData.push(['Valandos be viršvalandžių:', companySummary.totalCompanyHoursWithoutOvertime.toFixed(1)]);
    exportData.push(['Mėnesio norma:', companySummary.totalCompanyNorm.toFixed(1)]);
    exportData.push(['Viršvalandžiai:', companySummary.totalCompanyOvertime.toFixed(1)]);
    exportData.push(['Atostogos:', totalLeaveDays]);
    exportData.push(['Darbuotojai:', totalEmployeesCount]);
    exportData.push(['Bendra išmoka:', companySummary.hasUnspecifiedRates ? 'Nenurodyta' : `${companySummary.totalCompanyPayment?.toFixed(2) || '0.00'} €`]);
    exportData.push([]); // Blank row

    // Employee table headers
    const headers = [
      'Vardas Pavardė',
      'Telefono numeris',
      'Įdarbinimo data',
      'Atleidimo data',
      'Val. be viršvalandžių',
      'Viršvalandžiai',
      'Viso valandų',
      'Val. (su viršvalandžiais)',
      'Apmokėjimas (€)',
      'Atostogos (dienos)',
      'Apmokėtos atostogos (dienos)',
      'Liga (dienos)',
    ];
    exportData.push(headers);

    // Employee data
    employees.forEach(employee => {
      const summary = calculateEmployeeSummary(employee);
      exportData.push([
        `${employee.first_name} ${employee.last_name}`,
        employee.phone_number || '-',
        employee.start_date ? format(new Date(employee.start_date), 'yyyy-MM-dd') : '-',
        employee.termination_date ? format(new Date(employee.termination_date), 'yyyy-MM-dd') : '-',
        summary.hoursWithoutOvertime.toFixed(1),
        summary.overtime.toFixed(1),
        summary.totalHoursWorked.toFixed(1),
        (summary.hoursWithoutOvertime + (summary.overtime * 1.5)).toFixed(2),
        summary.paymentForTotalHours !== null ? summary.paymentForTotalHours.toFixed(2) : 'Nenurodyta',
        summary.leaveDays,
        summary.paidLeaveDays,
        summary.absenceDays,
      ]);
    });

    const ws = XLSX.utils.aoa_to_sheet(exportData);

    // Calculate column widths
    const colWidths: { wch: number }[] = [];
    exportData.forEach(row => {
      row.forEach((cellValue, colIndex) => {
        const cellLength = String(cellValue).length;
        if (!colWidths[colIndex]) {
          colWidths[colIndex] = { wch: 0 };
        }
        colWidths[colIndex].wch = Math.max(colWidths[colIndex].wch, cellLength + 2); // Add padding
      });
    });
    ws['!cols'] = colWidths;

    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, 'Mėnesio Statistika');

    const fileName = `menesio_statistika_${format(currentDate, 'yyyy_MM', { locale: lt })}.xlsx`;
    XLSX.writeFile(wb, fileName);
    showSuccess('Statistikos duomenys sėkmingai eksportuoti į Excel!');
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

export default ExportStatisticsToExcel;