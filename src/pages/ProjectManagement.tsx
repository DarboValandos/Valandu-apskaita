import React, { useState, useMemo, useEffect } from 'react';
import { useSupabase } from '@/components/SessionContextProvider';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Label } from '@/components/ui/label';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import * as z from 'zod';
import { showError, showSuccess } from '@/utils/toast';
import { Loader2, PlusCircle, Search, CalendarIcon } from 'lucide-react';
import { format, parseISO } from 'date-fns';
import { lt } from 'date-fns/locale';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  DialogFooter,
} from '@/components/ui/dialog';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import { Calendar } from '@/components/ui/calendar';
import { cn } from '@/lib/utils';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Project as SupabaseProject, WorkEntry, EmployeeSalary, Profile, ProjectExpense, ProjectInvoice, MonthlyNorm } from '@/types/supabase';
import ProjectSummaryTable from '@/components/ProjectSummaryTable';
import ProjectDetailsDialog from '@/components/ProjectDetailsDialog';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { calculateProjectDetails } from '@/utils/projectCalculations';

export interface ProjectWithDetails extends SupabaseProject {
  estimated_revenue: number;
  actual_revenue: number;
  actual_revenue_percentage: number;
  total_hours: number;
  labor_cost: number;
  actual_material_cost: number;
  actual_custom_cost: number;
  total_actual_expenses: number;
  allowed_expenses: number;
  remaining_allowed_expenses: number;
  current_profit: number;
  forecasted_profit: number;
  profitability_percentage: number;
  planned_hours: number;
  actual_work_progress_percentage: number;
  target_work_progress_by_today_percentage: number;
  average_hourly_rate: number;
  remaining_hours_to_profit_zero: number;
  total_labor_hours_budget_for_margin: number;
  remaining_hours_to_profit_zero_percentage: number;
  time_progress_percentage: number;
  time_remaining_days: number;
  overall_status: string;
  employees_data: {
    id: string;
    first_name: string | null;
    last_name: string | null;
    hours: number;
    cost: number;
  }[];
}

const projectFormSchema = z.object({
  name: z.string().min(1, "Projekto pavadinimas yra privalomas."),
  description: z.string().nullable(),
  client_name: z.string().min(1, "Užsakovo pavadinimas yra privalomas."),
  start_date: z.date({ required_error: "Pradžios data yra privaloma." }),
  end_date: z.date({ required_error: "Pabaigos data yra privaloma." }),
  status: z.enum(['active', 'completed', 'on_hold', 'cancelled']),
  progress_percentage: z.preprocess(
    (val: unknown) => parseFloat(String(val)),
    z.number().min(0, "Progresas negali būti mažesnis už 0.").max(100, "Progresas negali būti didesnis už 100.")
  ),
  material_cost: z.preprocess(
    (val: unknown) => parseFloat(String(val)),
    z.number().min(0, "Medžiagų kaštai negali būti neigiami.")
  ),
  revenue: z.preprocess(
    (val: unknown) => parseFloat(String(val)),
    z.number().min(0, "Pajamos negali būti neigiami.")
  ),
  desired_profit_margin: z.preprocess(
    (val: unknown) => parseFloat(String(val)),
    z.number().min(0, "Marža negali būti neigiama.").max(100, "Marža negali būti didesnė už 100.")
  ),
});

type ProjectFormValues = z.infer<typeof projectFormSchema>;

const ProjectManagement: React.FC = () => {
  const { supabase, effectiveProfile, effectiveCompanyId, adminViewingCompanyId, loading: authLoading } = useSupabase();
  const queryClient = useQueryClient();
  const [isFormDialogOpen, setIsFormDialogOpen] = useState(false);
  const [editingProject, setEditingProject] = useState<ProjectWithDetails | null>(null);
  const [isDetailsDialogOpen, setIsDetailsDialogOpen] = useState(false);
  const [selectedProjectForDetails, setSelectedProjectForDetails] = useState<ProjectWithDetails | null>(null);
  const [initialDetailsTab, setInitialDetailsTab] = useState<string>('general');
  const [searchTerm, setSearchTerm] = useState('');

  const {
    register,
    handleSubmit,
    formState: { errors, isSubmitting },
    reset,
    setValue,
    watch,
  } = useForm<ProjectFormValues>({
    resolver: zodResolver(projectFormSchema),
    defaultValues: {
      name: '',
      description: '',
      client_name: '',
      start_date: new Date(),
      end_date: new Date(),
      status: 'active',
      progress_percentage: 0,
      material_cost: 0,
      revenue: 0,
      desired_profit_margin: 0,
    },
  });

  const watchedStartDate = watch('start_date');
  const watchedEndDate = watch('end_date');
  const watchedStatus = watch('status');

  console.log('ProjectManagement: Component Rendered');
  console.log('ProjectManagement: effectiveCompanyId:', effectiveCompanyId);
  console.log('ProjectManagement: adminViewingCompanyId:', adminViewingCompanyId);
  console.log('ProjectManagement: effectiveProfile?.role:', effectiveProfile?.role);


  const { data: projectsData = [], isLoading: isLoadingProjects } = useQuery<SupabaseProject[]>({
    queryKey: ['projects', effectiveCompanyId, effectiveProfile?.role, adminViewingCompanyId],
    queryFn: async () => {
      if (!effectiveProfile) return [];

      let query = supabase
        .from('projects')
        .select('id, name, description, company_id, client_name, created_at, start_date, end_date, status, progress_percentage, material_cost, other_cost, revenue, desired_profit_margin, total_hours, total_labor_cost')
        .order('name', { ascending: true });

      if (effectiveProfile.role === 'admin') {
        if (adminViewingCompanyId) {
          query = query.eq('company_id', adminViewingCompanyId);
        }
      } else if (effectiveProfile.role === 'manager') {
        if (!effectiveCompanyId) {
          return [];
        }
        query = query.eq('company_id', effectiveCompanyId);
      } else {
        return [];
      }

      const { data, error } = await query;
      if (error) throw error;
      console.log('ProjectManagement: Fetched projectsData:', data.map(p => ({ id: p.id, name: p.name, company_id: p.company_id })));
      return data || [];
    },
    enabled: !!effectiveProfile && (effectiveProfile.role === 'admin' || (effectiveProfile.role === 'manager' && !!effectiveCompanyId)),
  });

  const projectIds = useMemo(() => {
    const ids = projectsData.map(p => p.id);
    console.log('ProjectManagement: projectIds (derived from projectsData):', ids);
    return ids;
  }, [projectsData]);

  const { data: allEmployeesData = [], isLoading: isLoadingEmployees } = useQuery<Profile[]>({
    queryKey: ['allEmployeesForProjects', effectiveCompanyId, adminViewingCompanyId],
    queryFn: async (): Promise<Profile[]> => {
      if (!effectiveProfile) return [];
      console.log('DEBUG allEmployeesData queryFn: effectiveProfile.role:', effectiveProfile.role, 'companyIdToFilter:', adminViewingCompanyId);

      let query = supabase
        .from('profiles')
        .select('id, first_name, last_name, role, avatar_url, email, company_id, job_title, created_at, start_date, phone_number, added_by_user_id, annual_leave_days, remaining_leave_days, individual_weekly_hours_norm')
        .in('role', ['employee', 'manager'])
        .order('last_name', { ascending: true });

      if (effectiveProfile.role === 'admin') {
        if (adminViewingCompanyId) {
          query = query.eq('company_id', adminViewingCompanyId);
        } else {
          query = supabase
            .from('profiles')
            .select('id, first_name, last_name, role, avatar_url, email, company_id, job_title, created_at, start_date, phone_number, added_by_user_id, annual_leave_days, remaining_leave_days, individual_weekly_hours_norm')
            .in('role', ['employee', 'manager'])
            .order('last_name', { ascending: true });
        }
      } else if (effectiveProfile.role === 'manager') {
        if (!effectiveCompanyId) {
          return [];
        }
        query = query.eq('company_id', effectiveCompanyId);
      } else {
        return [];
      }
      
      const { data, error } = await query;
      if (error) throw error;
      console.log('ProjectManagement: Fetched all employees for effective company (profiles):', data.map(e => ({ id: e.id, name: `${e.first_name} ${e.last_name}`, company_id: e.company_id })));
      return data as Profile[] || [];
    },
    enabled: !!effectiveProfile && (effectiveProfile.role === 'admin' || (effectiveProfile.role === 'manager' && !!effectiveCompanyId)),
  });

  const employeeIdsInScope = useMemo(() => {
    const ids = allEmployeesData.map(emp => emp.id);
    console.log("DEBUG: employeeIdsInScope (from allEmployeesData):", ids.length, 'IDs:', ids);
    return ids;
  }, [allEmployeesData]);

  const { data: workEntries = [], isLoading: isLoadingWorkEntries } = useQuery<WorkEntry[]>({
    queryKey: ['allWorkEntriesForCompany', effectiveCompanyId, adminViewingCompanyId, employeeIdsInScope],
    queryFn: async (): Promise<WorkEntry[]> => {
      if (!effectiveProfile || employeeIdsInScope.length === 0) {
        console.log('DEBUG workEntries queryFn: effectiveProfile is null or employeeIdsInScope is empty.');
        return [];
      }
      console.log('DEBUG workEntries queryFn: effectiveProfile.role:', effectiveProfile.role, 'employeeIdsInScope length:', employeeIdsInScope.length);

      let query = supabase
        .from('work_entries')
        .select('id, user_id, project_id, hours, date, entry_type, description, created_at, updated_at, created_by_user_id, approved, paid_leave, entry_mode_at_creation, start_time, end_time, break_time')
        .in('user_id', employeeIdsInScope);

      const { data, error } = await query;
      if (error) throw error;
      console.log('ProjectManagement: Fetched raw workEntries (after RLS filter):', data.map(e => ({ userId: e.user_id, projectId: e.project_id, date: e.date, hours: e.hours })));
      return data as WorkEntry[] || [];
    },
    enabled: !!effectiveProfile && employeeIdsInScope.length > 0,
  });

  const uniqueUserIdsFromWorkEntries = useMemo(() => {
    const ids = [...new Set((workEntries || []).map(we => we.user_id).filter(Boolean))] as string[];
    console.log('ProjectManagement: uniqueUserIdsFromWorkEntries (derived from workEntries):', ids);
    return ids;
  }, [workEntries]);

  const { data: projectExpenses = [], isLoading: isLoadingProjectExpenses } = useQuery<ProjectExpense[]>({
    queryKey: ['allProjectExpenses', projectIds],
    queryFn: async () => {
      if (projectIds.length === 0) {
        console.log('ProjectManagement: projectExpenses query skipped, projectIds is empty.');
        return [];
      }

      const { data, error } = await supabase
        .from('project_expenses')
        .select('*')
        .in('project_id', projectIds);

      if (error) throw error;
      console.log('ProjectManagement: Fetched projectExpenses:', data);
      return data || [];
    },
    enabled: projectIds.length > 0,
  });

  const { data: projectInvoices = [], isLoading: isLoadingProjectInvoices } = useQuery<ProjectInvoice[]>({
    queryKey: ['allProjectInvoices', projectIds],
    queryFn: async () => {
      if (projectIds.length === 0) {
        console.log('ProjectManagement: projectInvoices query skipped, projectIds is empty.');
        return [];
      }

      const { data, error } = await supabase
        .from('project_invoices')
        .select('*')
        .in('project_id', projectIds);

      if (error) throw error;
      console.log('ProjectManagement: Fetched projectInvoices:', data);
      return data || [];
    },
    enabled: projectIds.length > 0,
  });

  const uniqueUserIdsFromWorkEntriesAndCompany = useMemo(() => {
    const allEmployeeIdsInCompany = allEmployeesData.map(emp => emp.id);
    const combinedIds = [...new Set([...uniqueUserIdsFromWorkEntries, ...allEmployeeIdsInCompany])];
    console.log('ProjectManagement: combined uniqueUserIdsFromWorkEntriesAndCompany:', combinedIds);
    return combinedIds;
  }, [uniqueUserIdsFromWorkEntries, allEmployeesData]);


  const { data: employeeSalaries = [], isLoading: isLoadingSalaries } = useQuery<EmployeeSalary[]>({
    queryKey: ['allEmployeeSalaries', uniqueUserIdsFromWorkEntriesAndCompany],
    queryFn: async () => {
      if (uniqueUserIdsFromWorkEntriesAndCompany.length === 0) {
        console.log('ProjectManagement: employeeSalaries query skipped, uniqueUserIdsFromWorkEntriesAndCompany is empty.');
        return [];
      }

      const { data, error } = await supabase
        .from('employee_salaries')
        .select('id, user_id, hourly_rate, effective_date, created_at, updated_at')
        .in('user_id', uniqueUserIdsFromWorkEntriesAndCompany);

      if (error) throw error;
      console.log('ProjectManagement: Fetched employeeSalaries:', data);
      return data || [];
    },
    enabled: uniqueUserIdsFromWorkEntriesAndCompany.length > 0,
  });

  // NEW: Fetch all monthly norms for the company scope
  const { data: allMonthlyNorms = [], isLoading: isLoadingAllMonthlyNorms } = useQuery<MonthlyNorm[]>({
    queryKey: ['allMonthlyNormsForProjects', effectiveCompanyId, adminViewingCompanyId],
    queryFn: async (): Promise<MonthlyNorm[]> => {
      if (!effectiveProfile) return [];

      let query = supabase
        .from('monthly_norms')
        .select('*');

      if (effectiveProfile.role === 'admin') {
        if (adminViewingCompanyId) {
          query = query.eq('company_id', adminViewingCompanyId);
        }
      } else if (effectiveProfile.role === 'manager') {
        if (!effectiveCompanyId) {
          return [];
        }
        query = query.eq('company_id', effectiveCompanyId);
      } else {
        return [];
      }
      
      const { data, error } = await query;
      if (error) throw error;
      console.log('ProjectManagement: Fetched allMonthlyNorms:', data);
      return data || [];
    },
    enabled: !!effectiveProfile && (effectiveProfile.role === 'admin' || (effectiveProfile.role === 'manager' && !!effectiveCompanyId)),
  });


  const isLoadingAllData = isLoadingProjects || isLoadingWorkEntries || isLoadingProjectExpenses || isLoadingProjectInvoices || isLoadingSalaries || isLoadingEmployees || isLoadingAllMonthlyNorms;

  const projectsWithDetails = useMemo(() => {
    if (isLoadingAllData || !projectsData || !workEntries || !projectExpenses || !projectInvoices || !employeeSalaries || !allEmployeesData || !allMonthlyNorms) return [];

    console.log('DEBUG projectsWithDetails useMemo: allEmployeesData length:', allEmployeesData.length);
    console.log('DEBUG projectsWithDetails useMemo: workEntries length:', (workEntries as WorkEntry[]).length);

    const detailedProjects = projectsData.map(project =>
      calculateProjectDetails(project, workEntries as WorkEntry[], projectExpenses, projectInvoices, employeeSalaries, allEmployeesData as Profile[], allMonthlyNorms)
    );
    console.log('ProjectManagement: projectsWithDetails (after calculation):', detailedProjects.map(p => ({
      id: p.id,
      name: p.name,
      employees_data_count: p.employees_data.length,
      employees_data: p.employees_data.map(e => `${e.first_name} ${e.last_name} (${e.hours}h)`),
    })));
    return detailedProjects;
  }, [projectsData, workEntries, projectExpenses, projectInvoices, employeeSalaries, allEmployeesData, allMonthlyNorms, isLoadingAllData]);

  useEffect(() => {
    if (isDetailsDialogOpen && selectedProjectForDetails) {
      const updatedProject = projectsWithDetails.find(p => p.id === selectedProjectForDetails.id);
      if (updatedProject) {
        setSelectedProjectForDetails(updatedProject);
      }
    }
  }, [projectsWithDetails, isDetailsDialogOpen, selectedProjectForDetails]);

  const filteredProjects = useMemo(() => {
    if (!searchTerm) {
      return projectsWithDetails;
    }
    const lowerCaseSearchTerm = searchTerm.toLowerCase();
    return projectsWithDetails.filter(project =>
      project.name.toLowerCase().includes(lowerCaseSearchTerm) ||
      project.client_name.toLowerCase().includes(lowerCaseSearchTerm) ||
      project.description?.toLowerCase().includes(lowerCaseSearchTerm)
    );
  }, [projectsWithDetails, searchTerm]);

  const handleOpenAddDialog = () => {
    setEditingProject(null);
    reset({
      name: '',
      description: '',
      client_name: '',
      start_date: new Date(),
      end_date: new Date(),
      status: 'active',
      progress_percentage: 0,
      material_cost: 0,
      revenue: 0,
      desired_profit_margin: 0,
    });
    setIsFormDialogOpen(true);
  };

  const handleOpenEditDialog = (project: ProjectWithDetails) => {
    setEditingProject(project);
    reset({
      name: project.name,
      description: project.description,
      client_name: project.client_name,
      start_date: parseISO(project.start_date),
      end_date: parseISO(project.end_date),
      status: project.status,
      progress_percentage: project.progress_percentage,
      material_cost: project.material_cost,
      revenue: project.estimated_revenue,
      desired_profit_margin: project.desired_profit_margin,
    });
    setIsFormDialogOpen(true);
  };

  const handleCloseFormDialog = () => {
    setIsFormDialogOpen(false);
    setEditingProject(null);
    reset();
  };

  const handleOpenDetailsDialog = (project: ProjectWithDetails, initialTab: string = 'general') => {
    setSelectedProjectForDetails(project);
    setInitialDetailsTab(initialTab);
    setIsDetailsDialogOpen(true);
  };

  const handleCloseDetailsDialog = () => {
    setIsDetailsDialogOpen(false);
    setSelectedProjectForDetails(null);
    setInitialDetailsTab('general');
    queryClient.invalidateQueries({ queryKey: ['projects', effectiveCompanyId, effectiveProfile?.role, adminViewingCompanyId] });
    queryClient.invalidateQueries({ queryKey: ['allProjectExpenses', projectIds] });
    queryClient.invalidateQueries({ queryKey: ['allProjectInvoices', projectIds] });
    queryClient.invalidateQueries({ queryKey: ['allWorkEntriesForCompany', effectiveCompanyId, adminViewingCompanyId, employeeIdsInScope] });
    queryClient.invalidateQueries({ queryKey: ['allEmployeeSalaries', uniqueUserIdsFromWorkEntriesAndCompany] });
    queryClient.invalidateQueries({ queryKey: ['allEmployeesForProjects', effectiveCompanyId, adminViewingCompanyId] });
    queryClient.invalidateQueries({ queryKey: ['allMonthlyNormsForProjects', effectiveCompanyId, adminViewingCompanyId] });
  };

  const onFormSubmit = async (values: ProjectFormValues) => {
    if (!effectiveCompanyId && effectiveProfile?.role !== 'admin') {
      showError('Nepavyko nustatyti įmonės ID. Prašome prisijungti iš naujo.');
      return;
    }

    try {
      const projectData = {
        name: values.name,
        description: values.description,
        client_name: values.client_name,
        start_date: format(values.start_date, 'yyyy-MM-dd'),
        end_date: format(values.end_date, 'yyyy-MM-dd'),
        status: values.status,
        progress_percentage: 0,
        material_cost: 0,
        other_cost: 0,
        revenue: values.revenue,
        desired_profit_margin: values.desired_profit_margin,
      };

      if (editingProject) {
        const { progress_percentage, material_cost, ...editableProjectData } = projectData;
        const { error } = await supabase
          .from('projects')
          .update(editableProjectData)
          .eq('id', editingProject.id);

        if (error) throw error;
        showSuccess('Objektas sėkmingai atnaujintas!');
      } else {
        const targetCompanyId = effectiveCompanyId;
        if (!targetCompanyId && effectiveProfile?.role !== 'admin') {
          showError('Nepavyko nustatyti įmonės ID naujam objektui.');
          return;
        }
        
        const { error } = await supabase
          .from('projects')
          .insert({ ...projectData, company_id: targetCompanyId });

        if (error) throw error;
        showSuccess('Objektas sėkmingai pridėtas!');
      }
      queryClient.invalidateQueries({ queryKey: ['projects', effectiveCompanyId, effectiveProfile?.role, adminViewingCompanyId] });
      handleCloseFormDialog();
    } catch (error) {
      console.error('Klaida išsaugant objektą:', error);
      showError(error);
    }
  };

  const handleDeleteProject = async (projectId: string) => {
    try {
      const { error } = await supabase
        .from('projects')
        .delete()
        .eq('id', projectId);
      if (error) throw error;
      showSuccess('Objektas sėkmingai ištrintas!');
      queryClient.invalidateQueries({ queryKey: ['projects', effectiveCompanyId, effectiveProfile?.role, adminViewingCompanyId] });
    } catch (error) {
      console.error('Klaida trinant objektą:', error);
      showError(error);
    }
  };

  const handleMarkAsCompleted = async (projectId: string) => {
    try {
      const { error } = await supabase
        .from('projects')
        .update({ status: 'completed', progress_percentage: 100 })
        .eq('id', projectId);
      if (error) throw error;
      showSuccess('Objektas pažymėtas kaip užbaigtas!');
      queryClient.invalidateQueries({ queryKey: ['projects', effectiveCompanyId, effectiveProfile?.role, adminViewingCompanyId] });
      setSelectedProjectForDetails(prev => prev ? { ...prev, status: 'completed', progress_percentage: 100 } : null);
    } catch (error) {
      console.error('Klaida žymint objektą kaip užbaigtą:', error);
      showError(error);
    }
  };

  const canManageProjects = effectiveProfile && (effectiveProfile.role === 'admin' || effectiveProfile.role === 'manager');

  if (authLoading || isLoadingAllData) {
    return (
      <div className="flex items-center justify-center min-h-[calc(100vh-64px)]">
        <Loader2 className="h-8 w-8 animate-spin text-blue-600 mr-2" />
        <p className="text-lg text-gray-600">Kraunama objektų informacija...</p>
      </div>
    );
  }

  if (!canManageProjects) {
    return (
      <div className="p-6 bg-white rounded-lg shadow-md">
        <h2 className="text-3xl font-bold text-gray-800 mb-6">Objektų Valdymas</h2>
        <p className="text-red-500">Jūs neturite pakankamai teisių peržiūrėti šį puslapį.</p>
      </div>
    );
  }

  return (
    <div className="p-6 space-y-8">
      <Card>
        <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
          <CardTitle className="text-3xl font-bold text-gray-800">Objektų Valdymas</CardTitle>
          <div className="flex items-center space-x-2">
            <Button onClick={handleOpenAddDialog}>
              <PlusCircle className="mr-2 h-4 w-4" /> Pridėti objektą
            </Button>
          </div>
        </CardHeader>
        <CardContent>
          <div className="relative mb-4">
            <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
            <Input
              placeholder="Ieškoti objektų..."
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              className="pl-9"
            />
          </div>
          {filteredProjects.length === 0 ? (
            <p className="text-gray-600 text-center py-8">Nėra registruotų objektų.</p>
          ) : (
            <ProjectSummaryTable
              projects={filteredProjects}
              onDelete={handleDeleteProject}
              onViewDetails={handleOpenDetailsDialog}
              canManage={canManageProjects}
            />
          )}
        </CardContent>
      </Card>

      <Dialog open={isFormDialogOpen} onOpenChange={setIsFormDialogOpen}>
        <DialogContent className="max-w-[90vw] sm:max-w-2xl max-h-[90vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle>{editingProject ? 'Redaguoti objektą' : 'Pridėti naują objektą'}</DialogTitle>
            <DialogDescription>
              {editingProject ? 'Atnaujinkite objekto informaciją.' : 'Įveskite naujo objekto duomenis.'}
            </DialogDescription>
          </DialogHeader>
          <form onSubmit={handleSubmit(onFormSubmit)} className="grid grid-cols-1 md:grid-cols-2 gap-4 py-4">
            <div className="space-y-1">
              <Label htmlFor="name">Pavadinimas *</Label>
              <Input id="name" placeholder="Objekto pavadinimas" {...register('name')} disabled={isSubmitting} />
              {errors.name && <p className="text-red-500 text-sm mt-1">{errors.name.message}</p>}
            </div>
            <div className="space-y-1 md:col-span-2">
              <Label htmlFor="description">Aprašymas (neprivaloma)</Label>
              <Input id="description" placeholder="Trumpas aprašymas" {...register('description')} disabled={isSubmitting} />
              {errors.description && <p className="text-red-500 text-sm mt-1">{errors.description.message}</p>}
            </div>
            <div className="space-y-1">
              <Label htmlFor="client_name">Užsakovas *</Label>
              <Input id="client_name" placeholder="Užsakovo pavadinimas" {...register('client_name')} disabled={isSubmitting} />
              {errors.client_name && <p className="text-red-500 text-sm mt-1">{errors.client_name.message}</p>}
            </div>
            <div className="space-y-1">
              <Label htmlFor="status">Statusas *</Label>
              <Select value={watchedStatus} onValueChange={(value: ProjectFormValues['status']) => setValue('status', value)} disabled={isSubmitting}>
                <SelectTrigger id="status">
                  <SelectValue placeholder="Pasirinkite statusą" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="active">Aktyvus</SelectItem>
                  <SelectItem value="completed">Užbaigtas</SelectItem>
                  <SelectItem value="on_hold">Sustabdytas</SelectItem>
                  <SelectItem value="cancelled">Atšauktas</SelectItem>
                </SelectContent>
              </Select>
              {errors.status && <p className="text-red-500 text-sm mt-1">{errors.status.message}</p>}
            </div>
            <div className="space-y-1">
              <Label htmlFor="start_date">Pradžios data *</Label>
              <Popover>
                <PopoverTrigger asChild>
                  <Button
                    variant={"outline"}
                    className={cn(
                      "w-full justify-start text-left font-normal",
                      !watchedStartDate && "text-muted-foreground"
                    )}
                    disabled={isSubmitting}
                  >
                    <CalendarIcon className="mr-2 h-4 w-4" />
                    {watchedStartDate ? format(watchedStartDate, "yyyy-MM-dd", { locale: lt }) : <span>Pasirinkite datą</span>}
                  </Button>
                </PopoverTrigger>
                <PopoverContent className="w-auto p-0">
                  <Calendar
                    mode="single"
                    selected={watchedStartDate || undefined}
                    onSelect={(date) => setValue('start_date', date || new Date())}
                    initialFocus
                    locale={lt}
                  />
                </PopoverContent>
              </Popover>
              {errors.start_date && <p className="text-red-500 text-sm mt-1">{errors.start_date.message}</p>}
            </div>
            <div className="space-y-1">
              <Label htmlFor="end_date">Pabaigos data *</Label>
              <Popover>
                <PopoverTrigger asChild>
                  <Button
                    variant={"outline"}
                    className={cn(
                      "w-full justify-start text-left font-normal",
                      !watchedEndDate && "text-muted-foreground"
                    )}
                    disabled={isSubmitting}
                  >
                    <CalendarIcon className="mr-2 h-4 w-4" />
                    {watchedEndDate ? format(watchedEndDate, "yyyy-MM-dd", { locale: lt }) : <span>Pasirinkite datą</span>}
                  </Button>
                </PopoverTrigger>
                <PopoverContent className="w-auto p-0">
                  <Calendar
                    mode="single"
                    selected={watchedEndDate || undefined}
                    onSelect={(date) => setValue('end_date', date || new Date())}
                    initialFocus
                    locale={lt}
                  />
                </PopoverContent>
              </Popover>
              {errors.end_date && <p className="text-red-500 text-sm mt-1">{errors.end_date.message}</p>}
            </div>
            <div className="space-y-1">
              <Label htmlFor="revenue">Pajamos (sąmata, €) *</Label>
              <Input id="revenue" type="number" step="0.01" placeholder="0.00" {...register('revenue')} disabled={isSubmitting} />
              {errors.revenue && <p className="text-red-500 text-sm mt-1">{errors.revenue.message}</p>}
            </div>
            <div className="space-y-1">
              <Label htmlFor="desired_profit_margin">Pageidaujama pelno marža (%) *</Label>
              <Input id="desired_profit_margin" type="number" step="0.1" min="0" max="100" placeholder="0-100" {...register('desired_profit_margin')} disabled={isSubmitting} />
              {errors.desired_profit_margin && <p className="text-red-500 text-sm mt-1">{errors.desired_profit_margin.message}</p>}
            </div>

            <DialogFooter className="md:col-span-2 flex flex-col sm:flex-row sm:justify-end gap-2 mt-4">
              <Button type="button" variant="outline" onClick={handleCloseFormDialog} disabled={isSubmitting} className="w-full sm:w-auto">
                Atšaukti
              </Button>
              <Button type="submit" disabled={isSubmitting} className="w-full sm:w-auto">
                {isSubmitting ? (
                  <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                ) : (
                  editingProject ? 'Išsaugoti pakeitimus' : 'Pridėti'
                )}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      {selectedProjectForDetails && (
        <ProjectDetailsDialog
          isOpen={isDetailsDialogOpen}
          onClose={handleCloseDetailsDialog}
          initialProject={selectedProjectForDetails}
          onEdit={handleOpenEditDialog}
          onMarkAsCompleted={handleMarkAsCompleted}
          canManage={canManageProjects}
          initialTab={initialDetailsTab}
          allWorkEntries={workEntries as WorkEntry[]}
          allProjectExpenses={projectExpenses}
          allProjectInvoices={projectInvoices}
          allEmployeeSalaries={employeeSalaries}
          allEmployees={allEmployeesData as Profile[]}
          isLoadingAllData={isLoadingAllData}
          allMonthlyNorms={allMonthlyNorms}
        />
      )}
    </div>
  );
};

export default ProjectManagement;