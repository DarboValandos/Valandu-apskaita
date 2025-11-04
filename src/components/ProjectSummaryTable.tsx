import React from 'react';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table';
import { Button } from '@/components/ui/button';
import { Eye, PlusCircle, Trash2, AlertTriangle } from 'lucide-react';
import { format, parseISO } from 'date-fns';
import { lt } from 'date-fns/locale';
import { cn } from '@/lib/utils';
import { ProjectWithDetails } from '@/pages/ProjectManagement';
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
  AlertDialogTrigger,
} from '@/components/ui/alert-dialog';
import { Progress } from '@/components/ui/progress';
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip';
import ExportProjectsToExcel from './ExportProjectsToExcel'; // Import the new component

interface ProjectSummaryTableProps {
  projects: ProjectWithDetails[];
  onDelete: (projectId: string) => void;
  onViewDetails: (project: ProjectWithDetails, initialTab?: string) => void;
  canManage: boolean;
}

const ProjectSummaryTable: React.FC<ProjectSummaryTableProps> = ({
  projects,
  onDelete,
  onViewDetails,
  canManage,
}) => {
  const getOverallStatusColorClass = (status: string) => {
    if (status.includes('Nuostolingas')) {
      return 'bg-red-100 text-red-800';
    }
    if (status.includes('Prognozuojamas nuostolis') || status.includes('marža mažesnė')) {
      return 'bg-yellow-100 text-yellow-800';
    }
    if (status.includes('Pelningas')) { // Covers 'Pelningas, atitinka maržą'
      return 'bg-green-100 text-green-800';
    }
    return 'bg-gray-100 text-gray-800';
  };

  const getWarning = (project: ProjectWithDetails) => {
    const warnings: string[] = [];

    if (project.time_remaining_days < 7 && project.status === 'active') {
      warnings.push(`Liko mažiau nei 7 dienos iki termino!`);
    }
    if (project.total_actual_expenses > project.allowed_expenses * 0.9 && project.total_actual_expenses <= project.allowed_expenses && project.status === 'active') {
      warnings.push(`Išlaidos pasiekė 90% leidžiamų!`);
    }
    if (project.total_actual_expenses > project.allowed_expenses) {
      warnings.push('Faktinės išlaidos viršija leidžiamas!');
    }
    if (project.forecasted_profit < (project.estimated_revenue * project.desired_profit_margin / 100) && project.estimated_revenue > 0) {
      warnings.push(`Prognozuojamas pelnas mažesnis nei pageidaujama marža (${project.desired_profit_margin.toFixed(1)}%)!`);
    }
    if (project.remaining_hours_to_profit_zero > 0 && project.remaining_hours_to_profit_zero < 200) {
      warnings.push(`Liko mažiau nei 200 valandų iki pelnas taps 0!`);
    }
    return warnings;
  };

  return (
    <div className="overflow-x-auto w-full">
      <Table className="w-full">
        <TableHeader>
          <TableRow>
            <TableHead className="whitespace-nowrap">Pavadinimas</TableHead>
            <TableHead className="whitespace-nowrap">Užsakovas</TableHead>
            <TableHead className="whitespace-nowrap">Pradžia</TableHead>
            <TableHead className="whitespace-nowrap">Terminas</TableHead>
            <TableHead className="whitespace-nowrap">Liko dienų</TableHead>
            <TableHead>Progresas</TableHead>
            <TableHead className="text-right whitespace-nowrap">Darbo valandos</TableHead>
            <TableHead className="text-right whitespace-nowrap">Atlyginimų išlaidos</TableHead>
            <TableHead className="text-right whitespace-nowrap">Medžiagų išlaidos</TableHead>
            <TableHead className="text-right whitespace-nowrap">Kitos išlaidos</TableHead>
            <TableHead className="text-right whitespace-nowrap">Sąmata (Pajamos)</TableHead> {/* Updated header */}
            <TableHead className="text-right whitespace-nowrap">Aktavimas (Pajamos)</TableHead> {/* NEW: Actual Revenue */}
            <TableHead className="text-right whitespace-nowrap">Leidžiamos išlaidos</TableHead>
            <TableHead className="text-right whitespace-nowrap">Prognozuojamas pelnas</TableHead>
            <TableHead className="whitespace-nowrap">Statusas</TableHead>
            {canManage && <TableHead className="w-[200px] text-right whitespace-nowrap">Veiksmai</TableHead>}
          </TableRow>
        </TableHeader>
        <TableBody>
          {projects.map((project) => {
            const warnings = getWarning(project);
            
            return (
              <TableRow key={project.id} className={cn(getOverallStatusColorClass(project.overall_status))}>
                <TableCell className="font-medium whitespace-nowrap">
                  {project.name}
                  {warnings.length > 0 && (
                    <Tooltip>
                      <TooltipTrigger asChild>
                        <AlertTriangle className="h-4 w-4 ml-2 text-red-500 inline-block" />
                      </TooltipTrigger>
                      <TooltipContent>
                        {warnings.map((w, i) => <p key={i}>{w}</p>)}
                      </TooltipContent>
                    </Tooltip>
                  )}
                </TableCell>
                <TableCell className="whitespace-nowrap">{project.client_name}</TableCell>
                <TableCell className="whitespace-nowrap">{format(parseISO(project.start_date), 'yyyy-MM-dd', { locale: lt })}</TableCell>
                <TableCell className="whitespace-nowrap">{format(parseISO(project.end_date), 'yyyy-MM-dd', { locale: lt })}</TableCell>
                <TableCell className={cn(
                  "whitespace-nowrap",
                  project.time_remaining_days < 0 && 'text-red-600 font-semibold',
                  project.time_remaining_days >= 0 && project.time_remaining_days < 7 && 'text-yellow-600 font-semibold'
                )}>
                  {project.time_remaining_days < 0 ? 'Vėluoja' : `${project.time_remaining_days} d.`}
                </TableCell>
                <TableCell>
                  <div className="flex flex-col gap-1 items-center">
                    <Tooltip>
                      <TooltipTrigger asChild>
                        <div className="flex items-center gap-2 text-sm">
                          <span className="w-16 text-right">Tikslas:</span>
                          <Progress value={project.target_work_progress_by_today_percentage} className="w-[100px] h-2 bg-gray-200" indicatorClassName="bg-blue-500" />
                          <span className="w-8 text-left">{project.target_work_progress_by_today_percentage.toFixed(0)}%</span>
                        </div>
                      </TooltipTrigger>
                      <TooltipContent>
                        <p>Planuotas darbų progresas iki šiandien: {project.target_work_progress_by_today_percentage.toFixed(1)}%</p>
                        <p>Apskaičiuota pagal praėjusį laiką nuo projekto pradžios.</p>
                      </TooltipContent>
                    </Tooltip>
                    <Tooltip>
                      <TooltipTrigger asChild>
                        <div className="flex items-center gap-2 text-sm">
                          <span className="w-16 text-right">Likutis:</span>
                          <Progress value={project.remaining_hours_to_profit_zero_percentage} className="w-[100px] h-2" />
                          <span className="w-8 text-left">{project.remaining_hours_to_profit_zero_percentage.toFixed(0)}%</span>
                        </div>
                      </TooltipTrigger>
                      <TooltipContent>
                        <p>Likutis valandomis iki pelnas taps mažesnis nei pageidaujama marža: {project.remaining_hours_to_profit_zero.toFixed(1)} val.</p>
                        <p>Bendras darbo valandų biudžetas, kad būtų išlaikyta marža: {project.total_labor_hours_budget_for_margin.toFixed(1)} val.</p>
                      </TooltipContent>
                    </Tooltip>
                    {/* NEW: Aktavimas (%) Progress Bar */}
                    <Tooltip>
                      <TooltipTrigger asChild>
                        <div className="flex items-center gap-2 text-sm">
                          <span className="w-16 text-right">Aktavimas:</span>
                          <Progress value={project.actual_revenue_percentage} className="w-[100px] h-2" indicatorClassName="bg-purple-500" />
                          <span className="w-8 text-left">{project.actual_revenue_percentage.toFixed(0)}%</span>
                        </div>
                      </TooltipTrigger>
                      <TooltipContent>
                        <p>Užaktuota pajamų: {project.actual_revenue.toFixed(2)} €</p>
                        <p>Sąmata (planuojamos pajamos): {project.estimated_revenue.toFixed(2)} €</p>
                        <p>Užaktuota sąmatos: {project.actual_revenue_percentage.toFixed(1)}%</p>
                      </TooltipContent>
                    </Tooltip>
                  </div>
                </TableCell>
                <TableCell className="text-right whitespace-nowrap">{project.total_hours.toFixed(1)} val.</TableCell>
                <TableCell className="text-right whitespace-nowrap">{project.labor_cost.toFixed(2)} €</TableCell>
                <TableCell className="text-right whitespace-nowrap">{project.actual_material_cost.toFixed(2)} €</TableCell>
                <TableCell className="text-right whitespace-nowrap">{project.actual_custom_cost.toFixed(2)} €</TableCell>
                <TableCell className="text-right whitespace-nowrap">{project.estimated_revenue.toFixed(2)} €</TableCell> {/* Display estimated revenue */}
                <TableCell className="text-right whitespace-nowrap">{project.actual_revenue.toFixed(2)} €</TableCell> {/* Display actual revenue */}
                <TableCell className="text-right whitespace-nowrap">{project.allowed_expenses.toFixed(2)} €</TableCell>
                <TableCell className={cn("text-right whitespace-nowrap", project.forecasted_profit < 0 ? 'text-red-600' : 'text-green-600')}>
                  {project.forecasted_profit.toFixed(2)} € ({project.profitability_percentage.toFixed(1)}%)
                </TableCell>
                <TableCell className="whitespace-nowrap">
                  <span className={cn("px-2 py-1 rounded-full text-xs font-medium", getOverallStatusColorClass(project.overall_status))}>
                    {project.overall_status}
                  </span>
                </TableCell>
                {canManage && (
                  <TableCell className="text-right flex gap-2 justify-end whitespace-nowrap">
                    <ExportProjectsToExcel project={project} />
                    <Button variant="outline" size="icon" onClick={() => onViewDetails(project)}>
                      <Eye className="h-4 w-4" />
                    </Button>
                    <Button variant="outline" size="icon" onClick={() => onViewDetails(project, 'expenses')}>
                      <PlusCircle className="h-4 w-4" />
                    </Button>
                    <AlertDialog>
                      <AlertDialogTrigger asChild>
                        <Button variant="destructive" size="icon">
                          <Trash2 className="h-4 w-4" />
                        </Button>
                      </AlertDialogTrigger>
                      <AlertDialogContent>
                        <AlertDialogHeader>
                          <AlertDialogTitle>Ar tikrai norite ištrinti?</AlertDialogTitle>
                          <AlertDialogDescription>
                            Šis veiksmas negali būti atšauktas. Tai visam laikui ištrins projektą "{project.name}" ir visus su juo susijusius duomenis.
                          </AlertDialogDescription>
                        </AlertDialogHeader>
                        <AlertDialogFooter>
                          <AlertDialogCancel>Atšaukti</AlertDialogCancel>
                          <AlertDialogAction onClick={() => onDelete(project.id)}>
                            Ištrinti
                          </AlertDialogAction>
                        </AlertDialogFooter>
                      </AlertDialogContent>
                    </AlertDialog>
                  </TableCell>
                )}
              </TableRow>
            );
          })}
        </TableBody>
      </Table>
    </div>
  );
};

export default ProjectSummaryTable;