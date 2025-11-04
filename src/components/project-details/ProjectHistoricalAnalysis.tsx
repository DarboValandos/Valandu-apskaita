import React, { useMemo } from 'react';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import {
  ResponsiveContainer,
  LineChart,
  Line,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  Legend,
} from 'recharts';
import { format, parseISO, startOfMonth, endOfMonth, eachMonthOfInterval, isWeekend, eachDayOfInterval } from 'date-fns';
import { lt } from 'date-fns/locale';
import { WorkEntry, EmployeeSalary, ProjectExpense, ProjectInvoice, MonthlyNorm } from '@/types/supabase';
import { getHourlyRateForDate } from '@/utils/projectCalculations'; // Importuojame bendrą funkciją
import { isPublicHoliday } from '@/lib/utils';
import { ProjectWithDetails } from '@/pages/ProjectManagement'; // Import ProjectWithDetails

// Pagalbinė funkcija darbo dienoms skaičiuoti
const calculateWorkingDays = (date: Date): number => {
  const days = eachDayOfInterval({
    start: startOfMonth(date),
    end: endOfMonth(date),
  });
  return days.filter((day: Date) => !isWeekend(day) && !isPublicHoliday(day)).length;
};

interface MonthlyFinancialData {
  month: string;
  date: Date; // Added to store the actual month date for comparison
  hours: number;
  labor_cost: number;
  material_cost: number;
  other_cost: number;
  total_expenses: number;
  revenue: number;
  profit: number;
  normal_hours: number; // NEW: Normal hours for the month
  overtime_hours: number; // NEW: Overtime hours for the month
}

interface ProjectHistoricalAnalysisProps {
  project: ProjectWithDetails;
  projectWorkEntriesForHistorical: WorkEntry[];
  projectExpensesForHistorical: ProjectExpense[];
  projectInvoicesForHistorical: ProjectInvoice[];
  employeeSalariesForHistorical: EmployeeSalary[];
  allMonthlyNorms: MonthlyNorm[]; // NEW: Pass all monthly norms
}

const ProjectHistoricalAnalysis: React.FC<ProjectHistoricalAnalysisProps> = ({
  project,
  projectWorkEntriesForHistorical,
  projectExpensesForHistorical,
  projectInvoicesForHistorical,
  employeeSalariesForHistorical,
  allMonthlyNorms, // Destructure new prop
}) => {
  const chartData = useMemo(() => {
    const months = eachMonthOfInterval({
      start: startOfMonth(parseISO(project.start_date)),
      end: endOfMonth(parseISO(project.end_date)),
    });

    const dataMap: { [key: string]: MonthlyFinancialData } = {};
    const employeeMonthlyHoursMap = new Map<string, Map<string, number>>(); // employeeId -> monthKey -> totalHours

    // First pass: calculate total hours per employee per month (across all projects)
    projectWorkEntriesForHistorical.forEach((entry: WorkEntry) => {
      const entryDate = parseISO(entry.date);
      const monthKey = format(entryDate, 'yyyy-MM');
      if (entry.entry_type === 'hours' && entry.hours !== null) {
        if (!employeeMonthlyHoursMap.has(entry.user_id)) {
          employeeMonthlyHoursMap.set(entry.user_id, new Map());
        }
        const monthMap = employeeMonthlyHoursMap.get(entry.user_id)!;
        monthMap.set(monthKey, (monthMap.get(monthKey) || 0) + entry.hours);
      }
    });

    months.forEach(month => {
      const monthKey = format(month, 'yyyy-MM');
      dataMap[monthKey] = {
        month: format(month, 'yyyy LLLL', { locale: lt }),
        date: month,
        hours: 0,
        labor_cost: 0,
        material_cost: 0,
        other_cost: 0,
        total_expenses: 0,
        revenue: 0,
        profit: 0,
        normal_hours: 0, // Initialized
        overtime_hours: 0, // Initialized
      };
    });

    projectWorkEntriesForHistorical.forEach((entry: WorkEntry) => {
      const entryDate = parseISO(entry.date);
      const monthKey = format(entryDate, 'yyyy-MM');
      if (dataMap[monthKey]) {
        if (entry.entry_type === 'hours' && entry.hours !== null) {
          dataMap[monthKey].hours += entry.hours;

          const baseHourlyRate = getHourlyRateForDate(entry.user_id, entryDate, employeeSalariesForHistorical);
          const totalEmployeeHoursInMonth = employeeMonthlyHoursMap.get(entry.user_id)?.get(monthKey) || 0;

          const monthlyNormEntry = allMonthlyNorms.find(
            norm => norm.company_id === project.company_id && norm.year === entryDate.getFullYear() && norm.month === (entryDate.getMonth() + 1)
          );
          const monthlyNormHours = monthlyNormEntry?.hours_norm || (calculateWorkingDays(entryDate) * 8);

          // Calculate leave/absence days for norm adjustment (simplified for historical analysis)
          const employeeEntriesInMonth = projectWorkEntriesForHistorical.filter(e => e.user_id === entry.user_id && format(parseISO(e.date), 'yyyy-MM') === monthKey);
          const leaveAbsenceDaysInMonth = employeeEntriesInMonth.filter(
            e => (e.entry_type === 'leave' || e.entry_type === 'absence') && !isWeekend(parseISO(e.date)) && !isPublicHoliday(parseISO(e.date))
          ).length;
          const adjustedMonthlyNorm = Math.max(0, monthlyNormHours - (leaveAbsenceDaysInMonth * 8));

          const overtimeHoursForEmployeeInMonth = Math.max(0, totalEmployeeHoursInMonth - adjustedMonthlyNorm);
          const overtimePremiumPerNormalHour = totalEmployeeHoursInMonth > 0 ? (overtimeHoursForEmployeeInMonth * baseHourlyRate * 0.5) / totalEmployeeHoursInMonth : 0;
          const effectiveRateForEntry = baseHourlyRate + overtimePremiumPerNormalHour;
          
          dataMap[monthKey].labor_cost += entry.hours * effectiveRateForEntry;
        }
        // Add paid leave costs
        if (entry.entry_type === 'leave' && entry.paid_leave) {
          const baseHourlyRate = getHourlyRateForDate(entry.user_id, entryDate, employeeSalariesForHistorical);
          dataMap[monthKey].labor_cost += 8 * baseHourlyRate; // Assuming 8 hours per paid leave day
        }
      }
    });

    projectExpensesForHistorical.forEach((expense: ProjectExpense) => {
      const expenseDate = parseISO(expense.date);
      const monthKey = format(expenseDate, 'yyyy-MM');
      if (dataMap[monthKey]) {
        if (expense.category === 'material') {
          dataMap[monthKey].material_cost += expense.amount;
        } else {
          dataMap[monthKey].other_cost += expense.amount;
        }
      }
    });

    projectInvoicesForHistorical.forEach((invoice: ProjectInvoice) => {
      const invoiceDate = parseISO(invoice.invoice_date);
      const monthKey = format(invoiceDate, 'yyyy-MM');
      if (dataMap[monthKey]) {
        dataMap[monthKey].revenue += invoice.amount;
      }
    });

    Object.values(dataMap).forEach(monthData => {
      monthData.total_expenses = monthData.labor_cost + monthData.material_cost + monthData.other_cost;
      monthData.profit = monthData.revenue - monthData.total_expenses;
    });

    return Object.values(dataMap);
  }, [project, projectWorkEntriesForHistorical, projectExpensesForHistorical, projectInvoicesForHistorical, employeeSalariesForHistorical, allMonthlyNorms]);

  return (
    <Card>
      <CardHeader>
        <CardTitle>Istorinė analizė (mėnesiais)</CardTitle>
      </CardHeader>
      <CardContent>
        <div className="h-[300px] w-full">
          {chartData.length > 0 ? (
            <ResponsiveContainer width="100%" height="100%">
              <LineChart data={chartData} margin={{ top: 5, right: 30, left: 20, bottom: 5 }}>
                <CartesianGrid strokeDasharray="3 3" />
                <XAxis dataKey="month" />
                <YAxis />
                <Tooltip formatter={(value: number) => `${value.toFixed(2)}`} />
                <Legend />
                <Line type="monotone" dataKey="hours" stroke="#8884d8" name="Valandos" unit=" val." />
                <Line type="monotone" dataKey="labor_cost" stroke="#82ca9d" name="Darbo kaštai" unit=" €" />
                <Line type="monotone" dataKey="material_cost" stroke="#ff7300" name="Medžiagų kaštai" unit=" €" />
                <Line type="monotone" dataKey="other_cost" stroke="#8884d8" name="Kiti kaštai" unit=" €" />
                <Line type="monotone" dataKey="revenue" stroke="#3b82f6" name="Aktuotos pajamos" unit=" €" />
                <Line type="monotone" dataKey="profit" stroke="#ff7300" name="Pelnas" unit=" €" />
              </LineChart>
            </ResponsiveContainer>
          ) : (
            <p className="text-gray-600 text-center py-4">Nėra istorinių duomenų, kuriuos būtų galima atvaizduoti.</p>
          )}
        </div>
      </CardContent>
    </Card>
  );
};

export default ProjectHistoricalAnalysis;