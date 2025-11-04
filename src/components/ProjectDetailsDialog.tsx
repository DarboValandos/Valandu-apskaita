import React, { useState, useEffect, useCallback, useMemo } from 'react';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  DialogFooter,
} from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { ProjectWithDetails } from '@/pages/ProjectManagement';
import { Pencil, CheckCircle2, AlertTriangle, Loader2 } from 'lucide-react';
import ProjectGeneralInfo from './project-details/ProjectGeneralInfo';
import ProjectFinancials from './project-details/ProjectFinancials';
import ProjectHistoricalAnalysis from './project-details/ProjectHistoricalAnalysis';
import ProjectExpensesTab from './project-details/ProjectExpensesTab';
import ProjectEmployeeBreakdown from './project-details/ProjectEmployeeBreakdown';
import ProjectInvoicesTab from './project-details/ProjectInvoicesTab';
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useSupabase } from '@/components/SessionContextProvider';
import { showError, showSuccess } from '@/utils/toast';
import { ProjectExpense, WorkEntry, EmployeeSalary, Profile, ProjectInvoice, MonthlyNorm } from '@/types/supabase';
import { calculateProjectDetails } from '@/utils/projectCalculations';

interface ProjectDetailsDialogProps {
  isOpen: boolean;
  onClose: () => void;
  initialProject: ProjectWithDetails;
  onEdit: (project: ProjectWithDetails) => void;
  onMarkAsCompleted: (projectId: string) => void;
  canManage: boolean;
  initialTab?: string;
  allWorkEntries: WorkEntry[];
  allProjectExpenses: ProjectExpense[];
  allProjectInvoices: ProjectInvoice[];
  allEmployeeSalaries: EmployeeSalary[];
  allEmployees: Profile[];
  isLoadingAllData: boolean;
  allMonthlyNorms: MonthlyNorm[]; // NEW: Pass all monthly norms
}

const ProjectDetailsDialog: React.FC<ProjectDetailsDialogProps> = ({
  isOpen,
  onClose,
  initialProject,
  onEdit,
  onMarkAsCompleted,
  canManage,
  initialTab = 'general',
  allWorkEntries,
  allProjectExpenses,
  allProjectInvoices,
  allEmployeeSalaries,
  allEmployees,
  isLoadingAllData,
  allMonthlyNorms, // Destructure new prop
}) => {
  const { supabase, effectiveCompanyId } = useSupabase();
  const queryClient = useQueryClient();
  const [activeTab, setActiveTab] = useState(initialTab);
  const [currentProject, setCurrentProject] = useState<ProjectWithDetails>(initialProject);
  const [localProjectExpenses, setLocalProjectExpenses] = useState<ProjectExpense[]>(
    allProjectExpenses.filter(exp => exp.project_id === initialProject.id)
  );
  const [localProjectInvoices, setLocalProjectInvoices] = useState<ProjectInvoice[]>(
    allProjectInvoices.filter(inv => inv.project_id === initialProject.id)
  );

  const projectWorkEntriesForHistorical = useMemo(() => {
    return allWorkEntries.filter(entry => entry.project_id === initialProject.id && entry.entry_type === 'hours');
  }, [allWorkEntries, initialProject.id]);

  const employeeIdsInProject = useMemo(() => {
    return [...new Set(projectWorkEntriesForHistorical.map(entry => entry.user_id))];
  }, [projectWorkEntriesForHistorical]);

  const employeeSalariesForHistorical = useMemo(() => {
    return allEmployeeSalaries.filter(salary => employeeIdsInProject.includes(salary.user_id));
  }, [allEmployeeSalaries, employeeIdsInProject]);

  // Removed allEmployeesForHistorical as it was not used in ProjectHistoricalAnalysis

  useEffect(() => {
    setLocalProjectExpenses(allProjectExpenses.filter(exp => exp.project_id === initialProject.id));
  }, [allProjectExpenses, initialProject.id]);

  useEffect(() => {
    setLocalProjectInvoices(allProjectInvoices.filter(inv => inv.project_id === initialProject.id));
  }, [allProjectInvoices, initialProject.id]);

  useEffect(() => {
    const newCalculatedProject = calculateProjectDetails(
      initialProject,
      allWorkEntries,
      localProjectExpenses,
      localProjectInvoices,
      allEmployeeSalaries,
      allEmployees,
      allMonthlyNorms // Pass new prop
    );
    setCurrentProject(newCalculatedProject);
  }, [initialProject, allWorkEntries, localProjectExpenses, localProjectInvoices, allEmployeeSalaries, allEmployees, allMonthlyNorms]);

  useEffect(() => {
    setActiveTab(initialTab);
  }, [initialTab]);

  const getWarning = (projectToDisplay: ProjectWithDetails) => {
    const warnings: string[] = [];

    if (projectToDisplay.time_remaining_days < 7 && projectToDisplay.status === 'active') {
      warnings.push(`Liko mažiau nei 7 dienos iki termino!`);
    }
    if (projectToDisplay.total_actual_expenses > projectToDisplay.allowed_expenses * 0.9 && projectToDisplay.total_actual_expenses <= projectToDisplay.allowed_expenses && projectToDisplay.status === 'active') {
      warnings.push(`Išlaidos pasiekė 90% leidžiamų!`);
    }
    if (projectToDisplay.total_actual_expenses > projectToDisplay.allowed_expenses) {
      warnings.push('Faktinės išlaidos viršija leidžiamas!');
    }
    if (projectToDisplay.forecasted_profit < (projectToDisplay.estimated_revenue * projectToDisplay.desired_profit_margin / 100) && projectToDisplay.estimated_revenue > 0) {
      warnings.push(`Prognozuojamas pelnas mažesnis nei pageidaujama marža (${projectToDisplay.desired_profit_margin.toFixed(1)}%)!`);
    }
    if (projectToDisplay.remaining_hours_to_profit_zero > 0 && projectToDisplay.remaining_hours_to_profit_zero < 200) {
      warnings.push(`Liko mažiau nei 200 valandų iki pelnas taps 0!`);
    }
    return warnings;
  };

  const warnings = getWarning(currentProject);

  const markAsCompletedMutation = useMutation({
    mutationFn: async (projectId: string) => {
      const { error } = await supabase
        .from('projects')
        .update({ status: 'completed', progress_percentage: 100 })
        .eq('id', projectId);
      if (error) throw error;
      return projectId;
    },
    onSuccess: (projectId) => {
      showSuccess('Projektas pažymėtas kaip užbaigtas!');
      queryClient.invalidateQueries({ queryKey: ['projects', effectiveCompanyId] });
      queryClient.invalidateQueries({ queryKey: ['allProjectExpenses', effectiveCompanyId] });
      queryClient.invalidateQueries({ queryKey: ['allProjectInvoices', effectiveCompanyId] });
      onMarkAsCompleted(projectId);
      setCurrentProject(prev => ({ ...prev, status: 'completed', progress_percentage: 100 }));
    },
    onError: (err) => {
      console.error('Klaida žymint projektą kaip užbaigtą:', err);
      showError(err);
    },
  });

  const handleLocalProjectExpensesUpdate = useCallback((
    expenseChange: { type: 'add'; expense: ProjectExpense } | { type: 'delete'; expenseId: string }
  ) => {
    setLocalProjectExpenses(prevExpenses => {
      if (expenseChange.type === 'add') {
        return [...prevExpenses, expenseChange.expense];
      } else {
        return prevExpenses.filter(exp => exp.id !== expenseChange.expenseId);
      }
    });
  }, []);

  const handleLocalProjectInvoicesUpdate = useCallback((
    invoiceChange: { type: 'add'; invoice: ProjectInvoice } | { type: 'delete'; invoiceId: string }
  ) => {
    setLocalProjectInvoices(prevInvoices => {
      if (invoiceChange.type === 'add') {
        return [...prevInvoices, invoiceChange.invoice];
      } else {
        return prevInvoices.filter(inv => inv.id !== invoiceChange.invoiceId);
      }
    });
  }, []);


  return (
    <Dialog open={isOpen} onOpenChange={onClose}>
      <DialogContent className="max-w-[95vw] sm:max-w-4xl max-h-[90vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle className="flex items-center">
            {currentProject.name}
            {warnings.length > 0 && (
              <Tooltip>
                <TooltipTrigger asChild>
                  <AlertTriangle className="h-5 w-5 ml-3 text-red-500" />
                </TooltipTrigger>
                <TooltipContent>
                  {warnings.map((w, i) => <p key={i}>{w}</p>)}
                </TooltipContent>
              </Tooltip>
            )}
          </DialogTitle>
          <DialogDescription>
            Detali projekto informacija ir valdymas.
          </DialogDescription>
        </DialogHeader>

        <Tabs value={activeTab} onValueChange={setActiveTab} className="w-full">
          <TabsList className="grid w-full grid-cols-6">
            <TabsTrigger value="general">Bendra informacija</TabsTrigger>
            <TabsTrigger value="financials">Finansai ir kaštai</TabsTrigger>
            <TabsTrigger value="historical">Istorinė analizė</TabsTrigger>
            <TabsTrigger value="expenses">Išlaidos</TabsTrigger>
            <TabsTrigger value="invoices">Aktavimas</TabsTrigger>
            <TabsTrigger value="employees">Darbuotojai</TabsTrigger>
          </TabsList>
          <TabsContent value="general" className="mt-4">
            <ProjectGeneralInfo project={currentProject} />
          </TabsContent>
          <TabsContent value="financials" className="mt-4">
            <ProjectFinancials project={currentProject} />
          </TabsContent>
          <TabsContent value="historical" className="mt-4">
            {isLoadingAllData ? (
              <div className="flex items-center justify-center min-h-[200px]">
                <Loader2 className="h-8 w-8 animate-spin text-blue-600 mr-2" />
                <p className="text-lg text-gray-600">Kraunama istorinė analizė...</p>
              </div>
            ) : (
              <ProjectHistoricalAnalysis
                project={currentProject}
                projectWorkEntriesForHistorical={projectWorkEntriesForHistorical}
                projectExpensesForHistorical={localProjectExpenses}
                projectInvoicesForHistorical={localProjectInvoices}
                employeeSalariesForHistorical={employeeSalariesForHistorical}
                allMonthlyNorms={allMonthlyNorms} // Pass new prop
              />
            )}
          </TabsContent>
          <TabsContent value="expenses" className="mt-4">
            <ProjectExpensesTab
              projectId={currentProject.id}
              canManage={canManage}
              expenses={localProjectExpenses}
              onLocalProjectUpdate={handleLocalProjectExpensesUpdate}
            />
          </TabsContent>
          <TabsContent value="invoices" className="mt-4">
            <ProjectInvoicesTab
              projectId={currentProject.id}
              canManage={canManage}
              invoices={localProjectInvoices}
              onLocalProjectUpdate={handleLocalProjectInvoicesUpdate}
            />
          </TabsContent>
          <TabsContent value="employees" className="mt-4">
            <ProjectEmployeeBreakdown project={currentProject} />
          </TabsContent>
        </Tabs>

        {canManage && (
          <DialogFooter className="flex flex-col sm:flex-row sm:justify-between gap-2 mt-4">
            <div className="flex gap-2">
              {currentProject.status !== 'completed' && (
                <Button
                  variant="outline"
                  onClick={() => markAsCompletedMutation.mutate(currentProject.id)}
                  disabled={markAsCompletedMutation.isPending}
                >
                  {markAsCompletedMutation.isPending ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <CheckCircle2 className="mr-2 h-4 w-4" />}
                  Pažymėti kaip užbaigtą
                </Button>
              )}
            </div>
            <div className="flex gap-2">
              <Button variant="outline" onClick={() => onEdit(currentProject)}>
                <Pencil className="mr-2 h-4 w-4" /> Redaguoti
              </Button>
            </div>
          </DialogFooter>
        )}
      </DialogContent>
    </Dialog>
  );
};

export default ProjectDetailsDialog;