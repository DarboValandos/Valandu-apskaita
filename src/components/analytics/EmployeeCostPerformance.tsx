import React, { useState, useMemo } from 'react';
import { useSupabase } from '@/components/SessionContextProvider';
import { useQuery } from '@tanstack/react-query';
import { Profile, WorkEntry, MonthlyNorm, EmployeeSalary, Project } from '@/types/supabase';
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from '@/components/ui/card';
import { Loader2, CalendarIcon, Euro, TrendingUp, Clock, Briefcase, Filter, BarChart2, PieChart as PieChartIcon, Users, Maximize } from 'lucide-react';
import { format, startOfMonth, endOfMonth } from 'date-fns';
import { lt } from 'date-fns/locale';
import { Button } from '@/components/ui/button';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import { Calendar } from '@/components/ui/calendar';
import { cn } from '@/lib/utils';
import {
  ResponsiveContainer,
  BarChart,
  Bar,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  Legend,
  PieChart,
  Pie,
  Cell,
} from 'recharts';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table';
import { calculateEmployeeAnalytics, EmployeeAnalyticsSummary } from '@/utils/analyticsCalculations';
import ExportAnalyticsToExcel from '@/components/ExportAnalyticsToExcel';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Dialog, DialogContent, DialogHeader, DialogTitle } from '@/components/ui/dialog';

const COLORS_COST = ['#EF4444', '#F97316', '#EAB308', '#84CC16', '#22C55E', '#3B82F6', '#6366F1', '#A855F7', '#EC4899', '#F43F5E'];
const COLORS_HOURS = ['#3B82F6', '#6366F1', '#A855F7', '#EC4899', '#F43F5E', '#EF4444', '#F97316', '#EAB308', '#84CC16', '#22C55E'];
const COLORS_BREAKDOWN = {
  normal: '#22C55E', // Green
  overtime: '#F97316', // Orange
  leave: '#3B82F6', // Blue
};

interface EmployeeCostPerformanceProps {
  adminSelectedCompanyIdForAnalytics: string | null;
  selectedEmployeeIdForAnalytics: string | null;
  setSelectedEmployeeIdForAnalytics: (id: string | null) => void;
  allEmployees: Profile[];
  isLoadingAllEmployees: boolean;
  selectedMonth: Date; // NEW: Accept selectedMonth as prop
  setSelectedMonth: (date: Date) => void; // NEW: Accept setSelectedMonth as prop
}

const EmployeeCostPerformance: React.FC<EmployeeCostPerformanceProps> = ({
  adminSelectedCompanyIdForAnalytics,
  selectedEmployeeIdForAnalytics,
  setSelectedEmployeeIdForAnalytics,
  allEmployees,
  isLoadingAllEmployees,
  selectedMonth, // Use prop
  setSelectedMonth, // Use prop
}) => {
  const { supabase, effectiveProfile, effectiveCompanyId } = useSupabase();
  // Removed internal selectedMonth state
  const [selectedProjectId, setSelectedProjectId] = useState<string | null>(null);
  const [isMostExpensiveChartFullScreenOpen, setIsMostExpensiveChartFullScreenOpen] = useState(false);
  const [isHoursWorkedChartFullScreenOpen, setIsHoursWorkedChartFullScreenOpen] = useState(false); // NEW state for hours worked full screen

  const year = selectedMonth.getFullYear();
  const month = selectedMonth.getMonth() + 1;

  const companyIdToFilter = useMemo(() => {
    if (effectiveProfile?.role === 'admin') {
      return adminSelectedCompanyIdForAnalytics;
    }
    return effectiveCompanyId;
  }, [effectiveProfile?.role, adminSelectedCompanyIdForAnalytics, effectiveCompanyId]);

  const isQueryEnabled = useMemo(() => {
    if (!effectiveProfile) return false;
    if (effectiveProfile.role === 'admin') {
      return true;
    }
    if (effectiveProfile.role === 'manager') {
      return !!companyIdToFilter;
    }
    return false;
  }, [effectiveProfile, companyIdToFilter]);

  const { data: allProjects = [], isLoading: isLoadingAllProjects } = useQuery<Project[]>({
    queryKey: ['allProjectsForAnalytics', companyIdToFilter, effectiveProfile?.role],
    queryFn: async (): Promise<Project[]> => {
      if (!effectiveProfile) return [];
      let query = supabase
        .from('projects')
        .select('id, name, company_id, description, client_name, created_at, start_date, end_date, status, progress_percentage, material_cost, other_cost, revenue, desired_profit_margin, total_hours, total_labor_cost')
        .order('name', { ascending: true });

      if (effectiveProfile.role === 'admin') {
        if (companyIdToFilter) {
          query = query.eq('company_id', companyIdToFilter);
        }
      } else if (effectiveProfile.role === 'manager' && companyIdToFilter) {
        query = query.eq('company_id', companyIdToFilter);
      } else {
        return [];
      }
      
      const { data, error } = await query;
      if (error) throw error;
      console.log('EmployeeCostPerformance: Fetched allProjects:', data); // DEBUG LOG
      return data || [];
    },
    enabled: isQueryEnabled,
  });

  const { data: allWorkEntries = [], isLoading: isLoadingAllWorkEntries } = useQuery<WorkEntry[]>({
    queryKey: ['allWorkEntriesForAnalytics', companyIdToFilter, year, month, effectiveProfile?.role, allEmployees.map(e => e.id)],
    queryFn: async (): Promise<WorkEntry[]> => {
      if (!effectiveProfile || allEmployees.length === 0) return [];
      const startOfMonthFormatted = format(startOfMonth(selectedMonth), 'yyyy-MM-dd');
      const endOfMonthFormatted = format(endOfMonth(selectedMonth), 'yyyy-MM-dd');
      const employeeIdsInScope = allEmployees.map((e: Profile) => e.id);

      if (employeeIdsInScope.length === 0) return [];

      let query = supabase
        .from('work_entries')
        .select('id, user_id, project_id, hours, date, entry_type, paid_leave, description, created_at, updated_at, created_by_user_id, approved, entry_mode_at_creation, start_time, end_time, break_time')
        .in('user_id', employeeIdsInScope)
        .gte('date', startOfMonthFormatted)
        .lte('date', endOfMonthFormatted);
      
      // If a specific project is selected, filter work entries by that project
      if (selectedProjectId) {
        query = query.eq('project_id', selectedProjectId);
      }

      const { data, error } = await query;
      if (error) throw error;
      console.log('EmployeeCostPerformance: Fetched allWorkEntries:', data); // DEBUG LOG
      return data || [];
    },
    enabled: isQueryEnabled && allEmployees.length > 0,
  });

  const { data: allMonthlyNorms = [], isLoading: isLoadingAllMonthlyNorms } = useQuery<MonthlyNorm[]>({
    queryKey: ['allMonthlyNormsForAnalytics', companyIdToFilter, year, month, effectiveProfile?.role],
    queryFn: async (): Promise<MonthlyNorm[]> => {
      if (!effectiveProfile) return [];
      let query = supabase
        .from('monthly_norms')
        .select('*')
        .eq('year', year)
        .eq('month', month);

      if (effectiveProfile.role === 'admin') {
        if (companyIdToFilter) {
          query = query.eq('company_id', companyIdToFilter);
        }
      } else if (effectiveProfile.role === 'manager' && companyIdToFilter) {
        query = query.eq('company_id', companyIdToFilter);
      } else {
        return [];
      }
      
      const { data, error } = await query;
      if (error) throw error;
      console.log('EmployeeCostPerformance: Fetched allMonthlyNorms:', data); // DEBUG LOG
      return data || [];
    },
    enabled: isQueryEnabled,
  });

  const { data: allEmployeeSalaries = [], isLoading: isLoadingAllEmployeeSalaries } = useQuery<EmployeeSalary[]>({
    queryKey: ['allEmployeeSalariesForAnalytics', companyIdToFilter, effectiveProfile?.role, allEmployees.map(e => e.id)],
    queryFn: async (): Promise<EmployeeSalary[]> => {
      if (!effectiveProfile || allEmployees.length === 0) return [];
      const employeeIdsInScope = allEmployees.map((e: Profile) => e.id);

      if (employeeIdsInScope.length === 0) return [];

      const { data, error } = await supabase
        .from('employee_salaries')
        .select('*')
        .in('user_id', employeeIdsInScope);
      if (error) throw error;
      console.log('EmployeeCostPerformance: Fetched allEmployeeSalaries:', data); // DEBUG LOG
      return data || [];
    },
    enabled: isQueryEnabled && allEmployees.length > 0,
  });

  const isLoading = isLoadingAllEmployees || isLoadingAllProjects || isLoadingAllWorkEntries || isLoadingAllMonthlyNorms || isLoadingAllEmployeeSalaries;

  const analyticsData = useMemo<EmployeeAnalyticsSummary[]>(() => {
    if (isLoading || !allEmployees || !allWorkEntries || !allMonthlyNorms || !allEmployeeSalaries || !allProjects) return [];

    const filteredEmployeesForCalc = selectedEmployeeIdForAnalytics
      ? allEmployees.filter((emp: Profile) => emp.id === selectedEmployeeIdForAnalytics)
      : allEmployees;

    console.log('EmployeeCostPerformance: Calling calculateEmployeeAnalytics with:'); // DEBUG LOG
    console.log('  filteredEmployeesForCalc:', filteredEmployeesForCalc.map(e => e.first_name + ' ' + e.last_name));
    console.log('  allWorkEntries count:', allWorkEntries.length);
    console.log('  allMonthlyNorms count:', allMonthlyNorms.length);
    console.log('  allEmployeeSalaries count:', allEmployeeSalaries.length);
    console.log('  selectedMonth:', selectedMonth);
    console.log('  selectedProjectId:', selectedProjectId);
    console.log('  allProjects count:', allProjects.length);

    const result = calculateEmployeeAnalytics(
      filteredEmployeesForCalc,
      allWorkEntries as WorkEntry[],
      allMonthlyNorms,
      allEmployeeSalaries,
      selectedMonth,
      selectedProjectId,
      allProjects as Project[]
    );
    console.log('EmployeeCostPerformance: Result of calculateEmployeeAnalytics:', result); // DEBUG LOG
    return result;
  }, [
    isLoading,
    allEmployees,
    allWorkEntries,
    allMonthlyNorms,
    allEmployeeSalaries,
    selectedMonth,
    selectedEmployeeIdForAnalytics,
    selectedProjectId,
    allProjects,
  ]);

  const chartDataMostExpensive = useMemo(() => {
    return [...analyticsData]
      .sort((a, b) => b.totalCost - a.totalCost)
      .map(item => ({
        name: `${item.employee.first_name} ${item.employee.last_name}`,
        cost: parseFloat(item.totalCost.toFixed(2)),
      }));
  }, [analyticsData]);

  const chartDataHoursWorked = useMemo(() => {
    return [...analyticsData]
      .sort((a, b) => b.totalBillableHours - a.totalBillableHours) // Use totalBillableHours
      .map(item => ({
        name: `${item.employee.first_name} ${item.employee.last_name}`,
        hours: parseFloat(item.totalBillableHours.toFixed(1)), // Use totalBillableHours
      }));
  }, [analyticsData]);

  const chartDataHoursBreakdown = useMemo(() => {
    return analyticsData.map(item => ({
      name: `${item.employee.first_name} ${item.employee.last_name}`,
      normalHours: parseFloat(item.normalHours.toFixed(1)),
      overtimeHours: parseFloat(item.overtimeHours.toFixed(1)),
      leaveHours: parseFloat(item.leaveHours.toFixed(1)),
    }));
  }, [analyticsData]);

  const aggregatedHoursData = useMemo(() => {
    let totalNormalHours = 0;
    let totalOvertimeHours = 0;
    let totalLeaveHours = 0;

    analyticsData.forEach(item => {
      totalNormalHours += item.normalHours;
      totalOvertimeHours += item.overtimeHours;
      totalLeaveHours += item.leaveHours;
    });

    const data = [];
    if (totalNormalHours > 0) data.push({ name: 'Normalios valandos', value: parseFloat(totalNormalHours.toFixed(1)) });
    if (totalOvertimeHours > 0) data.push({ name: 'Viršvalandžiai', value: parseFloat(totalOvertimeHours.toFixed(1)) });
    if (totalLeaveHours > 0) data.push({ name: 'Atostogos', value: parseFloat(totalLeaveHours.toFixed(1)) });

    return data;
  }, [analyticsData]);


  const top3Expensive = useMemo(() => chartDataMostExpensive.slice(0, 3), [chartDataMostExpensive]);
  const top3Productive = useMemo(() => chartDataHoursWorked.slice(0, 3), [chartDataHoursWorked]);

  const selectedProjectName = useMemo(() => {
    return (allProjects as Project[]).find((p: Project) => p.id === selectedProjectId)?.name || null;
  }, [allProjects, selectedProjectId]);

  const selectedEmployeeProjectsWorkedOn = useMemo(() => {
    if (!selectedEmployeeIdForAnalytics) return [];
    const employeeSummary = analyticsData.find(item => item.employee.id === selectedEmployeeIdForAnalytics);
    return employeeSummary?.projectsWorkedOn || [];
  }, [analyticsData, selectedEmployeeIdForAnalytics]);

  const employeesWorkedInScopeCount = useMemo(() => {
    const employeeIds = new Set<string>();
    analyticsData.forEach(item => {
      employeeIds.add(item.employee.id);
    });
    return employeeIds.size;
  }, [analyticsData]);


  if (!effectiveCompanyId && effectiveProfile?.role === 'manager') {
    return (
      <div className="p-6 bg-white rounded-lg shadow-md">
        <h2 className="text-3xl font-bold text-gray-800 mb-6">Darbuotojų Analizė</h2>
        <p className="text-red-500">Jūs neturite pakankamai teisių peržiūrėti šį puslapį.</p>
      </div>
    );
  }

  return (
    <div className="p-6 space-y-8">
      <Card>
        <CardHeader>
          <CardTitle className="text-3xl font-bold text-gray-800 flex items-center">
            <BarChart2 className="h-7 w-7 mr-3" /> Darbuotojų Analizė
          </CardTitle>
          <CardDescription>
            Išsami darbuotojų kaštų ir našumo analizė pasirinktam laikotarpiui.
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-6">
          <div className="flex flex-wrap items-center gap-4 mb-6">
            <div className="flex items-center space-x-2">
              <Filter className="h-5 w-5 text-muted-foreground" />
              <span className="font-medium text-gray-700">Filtrai:</span>
            </div>
            {/* Month Filter */}
            <Popover>
              <PopoverTrigger asChild>
                <Button
                  variant={"outline"}
                  className={cn(
                    "w-[180px] justify-start text-left font-normal",
                    !selectedMonth && "text-muted-foreground"
                  )}
                >
                  <CalendarIcon className="mr-2 h-4 w-4" />
                  {selectedMonth ? format(selectedMonth, "yyyy LLLL", { locale: lt }) : <span>Pasirinkite mėnesį</span>}
                </Button>
              </PopoverTrigger>
              <PopoverContent className="w-auto p-0">
                <Calendar
                  mode="single"
                  month={selectedMonth}
                  onMonthChange={setSelectedMonth}
                  selected={selectedMonth}
                  onSelect={(date) => date && setSelectedMonth(date)}
                  initialFocus
                  locale={lt}
                />
              </PopoverContent>
            </Popover>

            {/* Employee Filter */}
            <Select
              value={selectedEmployeeIdForAnalytics || ''}
              onValueChange={(value: string) => setSelectedEmployeeIdForAnalytics(value === 'all' ? null : value)}
              disabled={isLoading}
            >
              <SelectTrigger className="w-[200px]">
                <SelectValue placeholder="Pasirinkite darbuotoją" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">Visi darbuotojai</SelectItem>
                {allEmployees.map((emp: Profile) => (
                  <SelectItem key={emp.id} value={emp.id}>
                    {emp.first_name} {emp.last_name}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>

            {/* Project Filter */}
            <Select
              value={selectedProjectId || ''}
              onValueChange={(value: string) => setSelectedProjectId(value === 'all' ? null : value)}
              disabled={isLoading}
            >
              <SelectTrigger className="w-[200px]">
                <SelectValue placeholder="Pasirinkite projektą" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">Visi projektai</SelectItem>
                {(allProjects as Project[]).map((proj: Project) => (
                  <SelectItem key={proj.id} value={proj.id}>
                    {proj.name}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>

            <ExportAnalyticsToExcel
              data={analyticsData}
              selectedMonth={selectedMonth}
              selectedProjectName={selectedProjectName}
            />
          </div>

          {isLoading ? (
            <div className="flex items-center justify-center min-h-[300px]">
              <Loader2 className="h-8 w-8 animate-spin text-blue-600 mr-2" />
              <p className="text-lg text-gray-600">Kraunami analitikos duomenys...</p>
            </div>
          ) : analyticsData.length === 0 ? (
            <p className="text-gray-600 text-center py-8">Nėra duomenų pagal pasirinktus filtrus.</p>
          ) : (
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-8">
              {/* NEW: Projects Worked On for Selected Employee */}
              {selectedEmployeeIdForAnalytics && selectedEmployeeProjectsWorkedOn.length > 0 && (
                <Card className="lg:col-span-2">
                  <CardHeader>
                    <CardTitle className="flex items-center"><Briefcase className="h-5 w-5 mr-2" /> Dirbti objektai</CardTitle>
                    <CardDescription>Pasirinktas darbuotojas dirbo šiuose objektuose per pasirinktą mėnesį.</CardDescription>
                  </CardHeader>
                  <CardContent>
                    <ul className="list-disc list-inside text-sm text-gray-700 space-y-1">
                      {selectedEmployeeProjectsWorkedOn.map(project => (
                        <li key={project.id}>{project.name}</li>
                      ))}
                    </ul>
                  </CardContent>
                </Card>
              )}
              {selectedEmployeeIdForAnalytics && selectedEmployeeProjectsWorkedOn.length === 0 && (
                <Card className="lg:col-span-2">
                  <CardHeader>
                    <CardTitle className="flex items-center"><Briefcase className="h-5 w-5 mr-2" /> Dirbti objektai</CardTitle>
                    <CardDescription>Pasirinktas darbuotojas nedirbo jokiame objekte per pasirinktą mėnesį.</CardDescription>
                  </CardHeader>
                  <CardContent>
                    <p className="text-sm text-gray-600">- Nėra dirbtų objektų -</p>
                  </CardContent>
                </Card>
              )}

              {/* UPDATED: Employee Count for Current Scope */}
              <Card className="lg:col-span-2">
                <CardHeader>
                  <CardTitle className="flex items-center"><Users className="h-5 w-5 mr-2" />
                    {selectedEmployeeIdForAnalytics ? (
                      "Pasirinktas darbuotojas"
                    ) : selectedProjectId ? (
                      `Darbuotojų skaičius objekte "${selectedProjectName}"`
                    ) : (
                      `Darbuotojų skaičius įmonėje per ${format(selectedMonth, 'yyyy LLLL', { locale: lt })}`
                    )}
                  </CardTitle>
                  <CardDescription>
                    {selectedEmployeeIdForAnalytics ? (
                      "Šiuo metu analizuojamas vienas darbuotojas."
                    ) : selectedProjectId ? (
                      `Unikalių darbuotojų, dirbusių objekte "${selectedProjectName}" per pasirinktą mėnesį, skaičius.`
                    ) : (
                      `Unikalių darbuotojų, dirbusių visoje įmonėje per ${format(selectedMonth, 'yyyy LLLL', { locale: lt })}, skaičius.`
                    )}
                  </CardDescription>
                </CardHeader>
                <CardContent>
                  <p className="text-2xl font-bold text-blue-600">{employeesWorkedInScopeCount}</p>
                </CardContent>
              </Card>

              {/* Summary Section */}
              <Card className="lg:col-span-2">
                <CardHeader>
                  <CardTitle>Apibendrinimas</CardTitle>
                </CardHeader>
                <CardContent className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  <div>
                    <h3 className="text-lg font-semibold mb-2">Brangiausi darbuotojai (Top 3)</h3>
                    <Table>
                      <TableHeader>
                        <TableRow>
                          <TableHead>Darbuotojas</TableHead>
                          <TableHead className="text-right">Kaina (€)</TableHead>
                        </TableRow>
                      </TableHeader>
                      <TableBody>
                        {top3Expensive.map((item, index) => (
                          <TableRow key={index}>
                            <TableCell>{item.name}</TableCell>
                            <TableCell className="text-right">{item.cost.toFixed(2)}</TableCell>
                          </TableRow>
                        ))}
                      </TableBody>
                    </Table>
                  </div>
                  <div>
                    <h3 className="text-lg font-semibold mb-2">Produktyviausi darbuotojai (Top 3)</h3>
                    <Table>
                      <TableHeader>
                        <TableRow>
                          <TableHead>Darbuotojas</TableHead>
                          <TableHead className="text-right">Valandos</TableHead>
                        </TableRow>
                      </TableHeader>
                      <TableBody>
                        {top3Productive.map((item, index) => (
                          <TableRow key={index}>
                            <TableCell>{item.name}</TableCell>
                            <TableCell className="text-right">{item.hours.toFixed(1)}</TableCell>
                          </TableRow>
                        ))}
                      </TableBody>
                    </Table>
                  </div>
                </CardContent>
              </Card>

              {/* Bar Chart – Most Expensive Employees */}
              <Card>
                <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
                  <CardTitle className="flex items-center"><Euro className="h-5 w-5 mr-2" /> Brangiausi darbuotojai</CardTitle>
                  <Button variant="ghost" size="icon" onClick={() => setIsMostExpensiveChartFullScreenOpen(true)}>
                    <Maximize className="h-4 w-4" />
                    <span className="sr-only">Visas ekranas</span>
                  </Button>
                </CardHeader>
                <CardContent className="h-[300px]">
                  <ResponsiveContainer width="100%" height="100%">
                    <BarChart data={chartDataMostExpensive} margin={{ top: 5, right: 30, left: 20, bottom: 5 }}>
                      <CartesianGrid strokeDasharray="3 3" />
                      <XAxis
                        dataKey="name"
                        angle={-45}
                        textAnchor="end"
                        height={0} // Hide labels in regular view
                        interval={0}
                        tick={false} // Hide ticks
                        axisLine={false} // Hide axis line
                        tickLine={false} // Hide tick line
                      />
                      <YAxis />
                      <Tooltip formatter={(value: number) => `${value.toFixed(2)} €`} />
                      <Legend />
                      <Bar dataKey="cost" fill={COLORS_COST[0]} name="Bendra kaina" />
                    </BarChart>
                  </ResponsiveContainer>
                </CardContent>
              </Card>

              {/* Bar Chart – Hours Worked per Employee */}
              <Card>
                <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2"> {/* Added flex for button */}
                  <CardTitle className="flex items-center"><Clock className="h-5 w-5 mr-2" /> Išdirbtos valandos darbuotojui</CardTitle>
                  <Button variant="ghost" size="icon" onClick={() => setIsHoursWorkedChartFullScreenOpen(true)}> {/* NEW button */}
                    <Maximize className="h-4 w-4" />
                    <span className="sr-only">Visas ekranas</span>
                  </Button>
                </CardHeader>
                <CardContent className="h-[300px]">
                  <ResponsiveContainer width="100%" height="100%">
                    <BarChart data={chartDataHoursWorked} margin={{ top: 5, right: 30, left: 20, bottom: 5 }}>
                      <CartesianGrid strokeDasharray="3 3" />
                      <XAxis
                        dataKey="name"
                        angle={-45}
                        textAnchor="end"
                        height={0} // Always hide labels
                        interval={0}
                        tick={false} // Always hide ticks
                        axisLine={false} // Always hide axis line
                        tickLine={false} // Always hide tick line
                      />
                      <YAxis />
                      <Tooltip formatter={(value: number) => `${value.toFixed(1)} val.`} />
                      <Legend />
                      <Bar dataKey="hours" fill={COLORS_HOURS[0]} name="Valandos" />
                    </BarChart>
                  </ResponsiveContainer>
                </CardContent>
              </Card>

              {/* KPI / Table – Cost per Hour (Efficiency) */}
              <Card className="lg:col-span-2">
                <CardHeader>
                  <CardTitle className="flex items-center"><TrendingUp className="h-5 w-5 mr-2" /> Kaina už valandą (Efektyvumas)</CardTitle>
                  <CardDescription>Darbuotojo kaštai už vieną išdirbtą valandą.</CardDescription>
                </CardHeader>
                <CardContent>
                  <div className="overflow-x-auto">
                    <Table>
                      <TableHeader>
                        <TableRow>
                          <TableHead>Darbuotojas</TableHead>
                          <TableHead className="text-right">Faktinės valandos</TableHead> {/* NEW: Actual Hours */}
                          <TableHead className="text-right">Bendrai valandų</TableHead> {/* UPDATED: Now total billable hours */}
                          <TableHead className="text-right">Bendra kaina (€)</TableHead>
                          <TableHead className="text-right">Kaina už valandą (€)</TableHead>
                          <TableHead className="text-right">Nenurodytas tarifas</TableHead>
                          <TableHead>Dirbti objektai</TableHead>
                        </TableRow>
                      </TableHeader>
                      <TableBody>
                        {analyticsData.sort((a, b) => a.costPerHour - b.costPerHour).map(item => (
                          <TableRow key={item.employee.id}>
                            <TableCell>{item.employee.first_name} {item.employee.last_name}</TableCell>
                            <TableCell className="text-right">{item.actualWorkedHours.toFixed(1)}</TableCell> {/* NEW: Actual Hours */}
                            <TableCell className="text-right">{item.totalBillableHours.toFixed(1)}</TableCell> {/* UPDATED: Total Billable Hours */}
                            <TableCell className="text-right">{item.totalCost.toFixed(2)}</TableCell>
                            <TableCell className="text-right">{item.costPerHour.toFixed(2)}</TableCell>
                            <TableCell className="text-right">{item.hasUnspecifiedRate ? 'Taip' : 'Ne'}</TableCell>
                            <TableCell>
                              {item.projectsWorkedOn.length > 0
                                ? item.projectsWorkedOn.map(p => p.name).join(', ')
                                : '-'}
                            </TableCell>
                          </TableRow>
                        ))}
                      </TableBody>
                    </Table>
                  </div>
                </CardContent>
              </Card>

              {/* Stacked Bar Chart – Hours Breakdown */}
              <Card className="lg:col-span-2">
                <CardHeader>
                  <CardTitle className="flex items-center"><Briefcase className="h-5 w-5 mr-2" /> Valandų pasiskirstymas (pagal darbuotojus)</CardTitle>
                  <CardDescription>Darbuotojo laiko pasiskirstymas (normalios, viršvalandžiai, atostogos).</CardDescription>
                </CardHeader>
                <CardContent className="h-[300px]">
                  <ResponsiveContainer width="100%" height="100%">
                    <BarChart data={chartDataHoursBreakdown} margin={{ top: 5, right: 30, left: 20, bottom: 5 }}>
                      <CartesianGrid strokeDasharray="3 3" />
                      <XAxis dataKey="name" angle={-45} textAnchor="end" height={120} interval={0} />
                      <YAxis />
                      <Tooltip formatter={(value: number) => `${value.toFixed(1)} val.`} />
                      <Legend />
                      <Bar dataKey="normalHours" stackId="a" fill={COLORS_BREAKDOWN.normal} name="Normalios valandos" />
                      <Bar dataKey="overtimeHours" stackId="a" fill={COLORS_BREAKDOWN.overtime} name="Viršvalandžiai" />
                      <Bar dataKey="leaveHours" stackId="a" fill={COLORS_BREAKDOWN.leave} name="Atostogos" />
                    </BarChart>
                  </ResponsiveContainer>
                </CardContent>
              </Card>

              {/* NEW: Pie Chart – Overall Hours Distribution */}
              <Card className="lg:col-span-2">
                <CardHeader>
                  <CardTitle className="flex items-center"><PieChartIcon className="h-5 w-5 mr-2" /> Bendras valandų pasiskirstymas</CardTitle>
                  <CardDescription>Visų darbuotojų darbo valandų, viršvalandžių ir atostogų valandų pasiskirstymas.</CardDescription>
                </CardHeader>
                <CardContent className="h-[300px] flex items-center justify-center">
                  {aggregatedHoursData.length > 0 ? (
                    <ResponsiveContainer width="100%" height="100%">
                      <PieChart>
                        <Pie
                          data={aggregatedHoursData}
                          cx="50%"
                          cy="50%"
                          outerRadius={100}
                          fill="#8884d8"
                          dataKey="value"
                          nameKey="name"
                          label={({ name, percent }) => `${name} (${(percent * 100).toFixed(1)}%)`}
                        >
                          {aggregatedHoursData.map((entry, index) => (
                            <Cell key={`cell-${index}`} fill={
                              entry.name === 'Normalios valandos' ? COLORS_BREAKDOWN.normal :
                              entry.name === 'Viršvalandžiai' ? COLORS_BREAKDOWN.overtime :
                              entry.name === 'Atostogos' ? COLORS_BREAKDOWN.leave :
                              COLORS_COST[index % COLORS_COST.length] // Fallback color
                            } />
                          ))}
                        </Pie>
                        <Tooltip formatter={(value: number) => `${value.toFixed(1)} val.`} />
                        <Legend />
                      </PieChart>
                    </ResponsiveContainer>
                  ) : (
                    <p className="text-gray-600">Nėra valandų duomenų, kuriuos būtų galima atvaizduoti.</p>
                  )}
                </CardContent>
              </Card>
            </div>
          )}
        </CardContent>
      </Card>

      {/* Full Screen Dialog for Most Expensive Employees Chart */}
      <Dialog open={isMostExpensiveChartFullScreenOpen} onOpenChange={setIsMostExpensiveChartFullScreenOpen}>
        <DialogContent className="max-w-[95vw] h-[90vh] p-6">
          <DialogHeader>
            <DialogTitle className="text-2xl font-bold text-gray-800 flex items-center">
              <Euro className="h-6 w-6 mr-2" /> Brangiausi darbuotojai (Visas ekranas)
            </DialogTitle>
          </DialogHeader>
          <div className="h-[calc(100%-60px)] w-full">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={chartDataMostExpensive} margin={{ top: 20, right: 30, left: 20, bottom: 5 }}>
                <CartesianGrid strokeDasharray="3 3" />
                <XAxis dataKey="name" angle={-45} textAnchor="end" height={120} interval={0} />
                <YAxis />
                <Tooltip formatter={(value: number) => `${value.toFixed(2)} €`} />
                <Legend />
                <Bar dataKey="cost" fill={COLORS_COST[0]} name="Bendra kaina" />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </DialogContent>
      </Dialog>

      {/* NEW: Full Screen Dialog for Hours Worked per Employee Chart */}
      <Dialog open={isHoursWorkedChartFullScreenOpen} onOpenChange={setIsHoursWorkedChartFullScreenOpen}>
        <DialogContent className="max-w-[95vw] h-[90vh] p-6">
          <DialogHeader>
            <DialogTitle className="text-2xl font-bold text-gray-800 flex items-center">
              <Clock className="h-6 w-6 mr-2" /> Išdirbtos valandos darbuotojui (Visas ekranas)
            </DialogTitle>
          </DialogHeader>
          <div className="h-[calc(100%-60px)] w-full">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={chartDataHoursWorked} margin={{ top: 20, right: 30, left: 20, bottom: 5 }}>
                <CartesianGrid strokeDasharray="3 3" />
                <XAxis dataKey="name" angle={-45} textAnchor="end" height={120} interval={0} />
                <YAxis />
                <Tooltip formatter={(value: number) => `${value.toFixed(1)} val.`} />
                <Legend />
                <Bar dataKey="hours" fill={COLORS_HOURS[0]} name="Valandos" />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </DialogContent>
      </Dialog>
    </div>
  );
};

export default EmployeeCostPerformance;