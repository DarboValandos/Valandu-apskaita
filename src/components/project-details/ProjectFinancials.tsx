import React from 'react';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { ProjectWithDetails } from '@/pages/ProjectManagement';
import { cn } from '@/lib/utils';
import { AlertTriangle } from 'lucide-react';
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip';

interface ProjectFinancialsProps {
  project: ProjectWithDetails;
}

const ProjectFinancials: React.FC<ProjectFinancialsProps> = ({ project }) => {
  const getProfitWarning = () => {
    const warnings: string[] = [];

    if (project.total_actual_expenses > project.allowed_expenses) {
      warnings.push('Faktinės išlaidos viršija leidžiamas!');
    }
    if (project.forecasted_profit < (project.estimated_revenue * project.desired_profit_margin / 100) && project.estimated_revenue > 0) {
      warnings.push(`Prognozuojamas pelnas mažesnis nei pageidaujama marža (${project.desired_profit_margin.toFixed(1)}%)!`);
    }
    
    // Specific warnings based on current vs. forecasted profit
    if (project.current_profit > 0 && project.forecasted_profit <= 0) {
      warnings.push('Projektas šiuo metu pelningas, bet prognozuojamas nuostolis!');
    } else if (project.current_profit <= 0 && project.forecasted_profit <= 0) {
      warnings.push('Projektas jau nuostolingas ir prognozuojamas nuostolis!');
    } else if (project.current_profit <= 0 && project.forecasted_profit > 0) {
      warnings.push('Projektas šiuo metu nuostolingas, bet prognozuojamas pelnas!');
    }

    return warnings;
  };

  const profitWarnings = getProfitWarning();

  return (
    <Card>
      <CardHeader>
        <CardTitle>Finansai ir kaštai</CardTitle>
      </CardHeader>
      <CardContent className="grid grid-cols-1 md:grid-cols-2 gap-4">
        <div>
          <p className="text-sm font-medium text-gray-500">Sąmata (Planuojamos pajamos)</p>
          <p className="text-lg font-semibold text-green-600">{project.estimated_revenue.toFixed(2)} €</p>
        </div>
        <div>
          <p className="text-sm font-medium text-gray-500">Faktinės pajamos (Aktavimas)</p>
          <p className="text-lg font-semibold text-blue-600">{project.actual_revenue.toFixed(2)} €</p>
        </div>
        <div>
          <p className="text-sm font-medium text-gray-500">Pageidaujama pelno marža</p>
          <p className="text-lg font-semibold">{project.desired_profit_margin.toFixed(1)}%</p>
        </div>
        <div className="md:col-span-2 border-t pt-4 mt-4">
          <p className="text-sm font-medium text-gray-500">Leidžiamos išlaidos (pagal sąmatą)</p>
          <p className="text-xl font-bold text-blue-600">{project.allowed_expenses.toFixed(2)} €</p>
        </div>
        <div>
          <p className="text-sm font-medium text-gray-500">Darbo kaštai</p>
          <p className="text-lg font-semibold">{project.labor_cost.toFixed(2)} €</p>
        </div>
        <div>
          <p className="text-sm font-medium text-gray-500">Medžiagų kaštai (faktiniai)</p>
          <p className="text-lg font-semibold">{project.actual_material_cost.toFixed(2)} €</p>
        </div>
        <div>
          <p className="text-sm font-medium text-gray-500">Kiti kaštai (faktiniai)</p>
          <p className="text-lg font-semibold">{project.actual_custom_cost.toFixed(2)} €</p>
        </div>
        <div className="md:col-span-2 border-t pt-4 mt-4">
          <p className="text-sm font-medium text-gray-500">Faktinės išlaidos</p>
          <p className={cn("text-xl font-bold", project.total_actual_expenses > project.allowed_expenses ? 'text-red-600' : 'text-gray-800')}>
            {project.total_actual_expenses.toFixed(2)} €
          </p>
        </div>
        <div className="md:col-span-2">
          <p className="text-sm font-medium text-gray-500">Likusios leidžiamos išlaidos</p>
          <p className={cn("text-xl font-bold", project.remaining_allowed_expenses < 0 ? 'text-red-600' : 'text-gray-800')}>
            {project.remaining_allowed_expenses.toFixed(2)} €
          </p>
        </div>
        <div className="md:col-span-2 border-t pt-4 mt-4 flex items-center">
          <p className="text-sm font-medium text-gray-500 mr-2">Faktinis pelnas</p>
          <p className={cn("text-2xl font-bold", project.current_profit < 0 ? 'text-red-600' : 'text-green-600')}>
            {project.current_profit.toFixed(2)} €
          </p>
        </div>
        <div className="md:col-span-2 flex items-center">
          <p className="text-sm font-medium text-gray-500 mr-2">Prognozuojamas pelnas</p>
          <p className={cn("text-2xl font-bold", project.forecasted_profit < 0 ? 'text-red-600' : 'text-green-600')}>
            {project.forecasted_profit.toFixed(2)} €
          </p>
          {profitWarnings.length > 0 && (
            <Tooltip>
              <TooltipTrigger asChild>
                <AlertTriangle className="h-5 w-5 ml-2 text-red-500" />
              </TooltipTrigger>
              <TooltipContent>
                {profitWarnings.map((w, i) => <p key={i}>{w}</p>)}
              </TooltipContent>
            </Tooltip>
          )}
        </div>
        <div className="md:col-span-2">
          <p className="text-sm font-medium text-gray-500">Pelningumo procentas</p>
          <p className={cn("text-xl font-bold", project.profitability_percentage < project.desired_profit_margin ? 'text-red-600' : 'text-green-600')}>
            {project.profitability_percentage.toFixed(2)}%
          </p>
        </div>
      </CardContent>
    </Card>
  );
};

export default ProjectFinancials;