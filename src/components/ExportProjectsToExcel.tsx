import React from 'react';
import { Button } from '@/components/ui/button';
import { FileDown } from 'lucide-react';
import * as XLSX from 'xlsx';
import { format, parseISO } from 'date-fns';
import { ProjectWithDetails } from '@/pages/ProjectManagement';
import { showError, showSuccess } from '@/utils/toast';

interface ExportProjectsToExcelProps {
  project: ProjectWithDetails; // Changed to single project
}

const ExportProjectsToExcel: React.FC<ExportProjectsToExcelProps> = ({ project }) => {
  const handleExport = () => {
    if (!project) {
      showError('Nėra objekto duomenų eksportavimui.');
      return;
    }

    const exportData: any[][] = [];

    // Headers
    const headers = [
      'Pavadinimas',
      'Užsakovas',
      'Pradžios data',
      'Pabaigos data',
      'Liko dienų',
      'Laiko progresas (%)',
      'Planuotas darbų progresas (%)',
      'Likutis valandomis (%) (iki 0 pelno)',
      'Sąmata (Planuojamos pajamos, €)', // Updated header
      'Aktavimas (Faktinės pajamos, €)', // NEW: Actual Revenue
      'Pageidaujama pelno marža (%)',
      'Leidžiamos išlaidos (€)',
      'Faktinės išlaidos (€)',
      'Likusios leidžiamos išlaidos (€)',
      'Faktinis pelnas (€)',
      'Prognozuojamas pelnas (€)',
      'Pelningumo procentas (%)',
      'Bendras statusas',
      'Darbo valandos (faktinės)',
      'Darbo kaštai (€)',
      'Medžiagų kaštai (faktiniai, €)',
      'Kiti (pasirinktiniai) kaštai (faktiniai, €)',
    ];
    exportData.push(headers);

    // Data row for the single project
    const rowData = [
      project.name,
      project.client_name,
      format(parseISO(project.start_date), 'yyyy-MM-dd'),
      format(parseISO(project.end_date), 'yyyy-MM-dd'),
      project.time_remaining_days,
      project.time_progress_percentage.toFixed(1),
      project.target_work_progress_by_today_percentage.toFixed(1),
      project.remaining_hours_to_profit_zero_percentage.toFixed(1),
      project.estimated_revenue.toFixed(2), // Use estimated_revenue
      project.actual_revenue.toFixed(2),    // Use actual_revenue
      project.desired_profit_margin.toFixed(1),
      project.allowed_expenses.toFixed(2),
      project.total_actual_expenses.toFixed(2),
      project.remaining_allowed_expenses.toFixed(2),
      project.current_profit.toFixed(2),
      project.forecasted_profit.toFixed(2),
      project.profitability_percentage.toFixed(2),
      project.overall_status,
      project.total_hours.toFixed(1),
      project.labor_cost.toFixed(2),
      project.actual_material_cost.toFixed(2),
      project.actual_custom_cost.toFixed(2),
    ];
    exportData.push(rowData);

    const ws = XLSX.utils.aoa_to_sheet(exportData);

    // Calculate column widths
    const colWidths = headers.map((header, colIndex) => {
      const headerLength = header.length;
      const cellValue = String(rowData[colIndex]);
      const cellLength = cellValue.length;
      // Add a small padding (e.g., 2 characters) for better readability
      return { wch: Math.max(headerLength, cellLength) + 2 }; 
    });

    ws['!cols'] = colWidths;

    // Apply centering to all cells with data
    const range = XLSX.utils.decode_range(ws['!ref'] || "A1"); // Get the range of cells with data
    for (let R = range.s.r; R <= range.e.r; ++R) {
      for (let C = range.s.c; C <= range.e.c; ++C) {
        const cellRef = XLSX.utils.encode_cell({ r: R, c: C });
        if (!ws[cellRef]) continue; // Skip if cell doesn't exist
        if (!ws[cellRef].s) ws[cellRef].s = {}; // Initialize style object if it doesn't exist
        ws[cellRef].s.alignment = { horizontal: 'center', vertical: 'center' };
      }
    }

    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, 'Objektas');

    const fileName = `objektas_${project.name.replace(/[^a-z0-9]/gi, '_')}_${format(new Date(), 'yyyy_MM_dd')}.xlsx`;
    XLSX.writeFile(wb, fileName);
    showSuccess(`Objektas "${project.name}" sėkmingai eksportuotas į Excel!`);
  };

  return (
    <Button onClick={handleExport} variant="outline" size="sm">
      <FileDown className="h-4 w-4" />
    </Button>
  );
};

export default ExportProjectsToExcel;