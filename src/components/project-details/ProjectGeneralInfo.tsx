import React, { useMemo } from 'react';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { ProjectWithDetails } from '@/pages/ProjectManagement';
import { format, parseISO } from 'date-fns';
import { lt } from 'date-fns/locale';
import { Badge } from '@/components/ui/badge';
import {
  ResponsiveContainer,
  PieChart,
  Pie,
  Cell,
  Tooltip,
  Legend,
} from 'recharts';

interface ProjectGeneralInfoProps {
  project: ProjectWithDetails;
}

const COLORS = ['#4CAF50', '#FFC107', '#03A9F4', '#FF5722']; // Green for Profit, Yellow for Labor, Blue for Material, Orange for Other

const ProjectGeneralInfo: React.FC<ProjectGeneralInfoProps> = ({ project }) => {
  const getStatusBadge = (status: string) => {
    switch (status) {
      case 'active': return <Badge variant="default" className="bg-green-500">Aktyvus</Badge>;
      case 'completed': return <Badge variant="default" className="bg-blue-500">Užbaigtas</Badge>;
      case 'on_hold': return <Badge variant="default" className="bg-yellow-500">Sustabdytas</Badge>;
      case 'cancelled': return <Badge variant="destructive">Atšauktas</Badge>;
      default: return <Badge variant="secondary">{status}</Badge>;
    }
  };

  const pieChartData = useMemo(() => {
    const data = [];
    if (project.current_profit > 0) {
      data.push({ name: 'Pelnas', value: project.current_profit });
    }
    if (project.labor_cost > 0) {
      data.push({ name: 'Darbo kaštai', value: project.labor_cost });
    }
    if (project.actual_material_cost > 0) {
      data.push({ name: 'Medžiagų kaštai', value: project.actual_material_cost });
    }
    if (project.actual_custom_cost > 0) {
      data.push({ name: 'Kiti kaštai', value: project.actual_custom_cost });
    }
    return data;
  }, [project.current_profit, project.labor_cost, project.actual_material_cost, project.actual_custom_cost]);

  return (
    <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
      <Card>
        <CardHeader>
          <CardTitle>Bendra informacija</CardTitle>
        </CardHeader>
        <CardContent className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <div>
            <p className="text-sm font-medium text-gray-500">Pavadinimas</p>
            <p className="text-lg font-semibold">{project.name}</p>
          </div>
          <div>
            <p className="text-sm font-medium text-gray-500">Užsakovas</p>
            <p className="text-lg">{project.client_name}</p>
          </div>
          <div className="md:col-span-2">
            <p className="text-sm font-medium text-gray-500">Aprašymas</p>
            <p className="text-lg">{project.description || '-'}</p>
          </div>
          <div>
            <p className="text-sm font-medium text-gray-500">Statusas</p>
            <div className="text-lg">{getStatusBadge(project.status)}</div> {/* Changed <p> to <div> here */}
          </div>
          <div>
            <p className="text-sm font-medium text-gray-500">Pradžios data</p>
            <p className="text-lg">{format(parseISO(project.start_date), 'yyyy-MM-dd', { locale: lt })}</p>
          </div>
          <div>
            <p className="text-sm font-medium text-gray-500">Pabaigos data</p>
            <p className="text-lg">{format(parseISO(project.end_date), 'yyyy-MM-dd', { locale: lt })}</p>
          </div>
          <div className="md:col-span-2">
            <p className="text-sm font-medium text-gray-500">Pageidaujama pelno marža</p>
            <p className="text-lg font-semibold">{project.desired_profit_margin.toFixed(1)}%</p>
          </div>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>Finansinė struktūra</CardTitle>
        </CardHeader>
        <CardContent className="h-[300px] w-full flex items-center justify-center">
          {pieChartData.length > 0 ? (
            <ResponsiveContainer width="100%" height="100%">
              <PieChart>
                <Pie
                  data={pieChartData}
                  cx="50%"
                  cy="50%"
                  outerRadius={100}
                  fill="#8884d8"
                  dataKey="value"
                  nameKey="name"
                  label={({ name, percent }) => `${name} (${(percent * 100).toFixed(1)}%)`}
                >
                  {pieChartData.map((_, index) => (
                    <Cell key={`cell-${index}`} fill={COLORS[index % COLORS.length]} />
                  ))}
                </Pie>
                <Tooltip formatter={(value: number) => `${value.toFixed(2)} €`} />
                <Legend />
              </PieChart>
            </ResponsiveContainer>
          ) : (
            <p className="text-gray-600">Nėra finansinių duomenų, kuriuos būtų galima atvaizduoti.</p>
          )}
        </CardContent>
      </Card>
    </div>
  );
};

export default ProjectGeneralInfo;