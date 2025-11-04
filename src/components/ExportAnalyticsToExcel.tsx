import React from 'react';
import { Button } from '@/components/ui/button';
import { FileDown } from 'lucide-react';
import * as XLSX from 'xlsx';
import { format } from 'date-fns';
import { lt } from 'date-fns/locale';
import { showError, showSuccess } from '@/utils/toast';
import { EmployeeAnalyticsSummary } from '@/utils/analyticsCalculations';

interface ExportAnalyticsToExcelProps {
  data: EmployeeAnalyticsSummary[];
  selectedMonth: Date;
  selectedProjectName: string | null;
}

const ExportAnalyticsToExcel: React.FC<ExportAnalyticsToExcelProps> = ({ data, selectedMonth, selectedProjectName }) => {
  const handleExport = () => {
    if (!data || data.length === 0) {
      showError('Nėra duomenų eksportavimui.');
      return;
    }

    const exportData: any[][] = [];

    // Title and filters
    exportData.push(['Darbuotojų Analizė']);
    exportData.push([`Mėnuo: ${format(selectedMonth, 'yyyy LLLL', { locale: lt })}`]);
    exportData.push([`Projektas: ${selectedProjectName || 'Visi projektai'}`]);
    exportData.push([]); // Blank row

    // Headers
    const headers = [
      'Vardas',
      'Pavardė',
      'El. paštas',
      'Pareigos',
      'Faktinės valandos', // NEW: Actual Worked Hours
      'Bendrai valandų (su apmok. atost.)', // UPDATED: Total Billable Hours
      'Normalios valandos',
      'Viršvalandžiai',
      'Atostogų dienos',
      'Atostogų valandos',
      'Ligos/Nedarbingumo dienos',
      'Bendra kaina (€)',
      'Kaina už valandą (€)',
      'Nenurodytas tarifas',
    ];
    exportData.push(headers);

    // Data rows
    data.forEach(item => {
      exportData.push([
        item.employee.first_name || '',
        item.employee.last_name || '',
        item.employee.email || '',
        item.employee.job_title || '-',
        item.actualWorkedHours.toFixed(1), // NEW: Actual Worked Hours
        item.totalBillableHours.toFixed(1), // UPDATED: Total Billable Hours
        item.normalHours.toFixed(1),
        item.overtimeHours.toFixed(1),
        item.leaveDays,
        item.leaveHours,
        item.absenceDays,
        item.totalCost.toFixed(2),
        item.costPerHour.toFixed(2),
        item.hasUnspecifiedRate ? 'Taip' : 'Ne',
      ]);
    });

    const ws = XLSX.utils.aoa_to_sheet(exportData);

    // Calculate column widths
    const colWidths = headers.map((header, colIndex) => {
      const headerLength = header.length;
      const maxCellLength = Math.max(...data.map(row => String(exportData[data.indexOf(row) + 4][colIndex]).length)); // +4 for header rows
      return { wch: Math.max(headerLength, maxCellLength) + 2 };
    });

    ws['!cols'] = colWidths;

    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, 'Darbuotojų Analizė');

    const fileName = `darbuotoju_analize_${format(selectedMonth, 'yyyy_MM', { locale: lt })}${selectedProjectName ? `_${selectedProjectName.replace(/[^a-z0-9]/gi, '_')}` : ''}.xlsx`;
    XLSX.writeFile(wb, fileName);
    showSuccess('Analitikos duomenys sėkmingai eksportuoti į Excel!');
  };

  return (
    <Button onClick={handleExport} variant="outline" size="sm">
      <FileDown className="h-4 w-4 mr-2" /> Eksportuoti į Excel
    </Button>
  );
};

export default ExportAnalyticsToExcel;