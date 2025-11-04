import React from 'react';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { ProjectWithDetails } from '@/pages/ProjectManagement';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table';

interface ProjectEmployeeBreakdownProps {
  project: ProjectWithDetails;
}

const ProjectEmployeeBreakdown: React.FC<ProjectEmployeeBreakdownProps> = ({ project }) => {
  // The employees_data is already sorted by hours in descending order in ProjectManagement.tsx
  const sortedEmployees = [...project.employees_data].sort((a, b) => b.hours - a.hours);

  return (
    <Card>
      <CardHeader>
        <CardTitle>Darbuotojai dirbę šiame objekte</CardTitle>
      </CardHeader>
      <CardContent>
        {sortedEmployees.length === 0 ? (
          <p className="text-gray-600 text-center py-4">Nėra darbo įrašų šiam projektui.</p>
        ) : (
          <div className="overflow-x-auto">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Darbuotojas</TableHead>
                  <TableHead className="text-right">Valandos</TableHead>
                  <TableHead className="text-right">Kaštai</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {sortedEmployees.map((employee) => (
                  <TableRow key={employee.id}>
                    <TableCell className="font-medium">{employee.first_name} {employee.last_name}</TableCell>
                    <TableCell className="text-right">{employee.hours.toFixed(1)} val.</TableCell>
                    <TableCell className="text-right">{employee.cost.toFixed(2)} €</TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </div>
        )}
      </CardContent>
    </Card>
  );
};

export default ProjectEmployeeBreakdown;