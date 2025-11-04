import React, { useMemo } from 'react';
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from '@/components/ui/card';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table';
import { WorkEntry, Profile } from '@/types/supabase';
import { format, parseISO, getYear } from 'date-fns';
import { lt } from 'date-fns/locale';
import { LayoutList } from 'lucide-react';

interface NoProjectWorkEntriesTableProps {
  workEntries: WorkEntry[];
  allEmployees: Profile[];
  selectedYear: number;
}

const NoProjectWorkEntriesTable: React.FC<NoProjectWorkEntriesTableProps> = ({
  workEntries,
  allEmployees,
  selectedYear,
}) => {
  const filteredEntries = useMemo(() => {
    return workEntries.filter(
      (entry) =>
        entry.project_id === null &&
        entry.entry_type === 'hours' &&
        getYear(parseISO(entry.date)) === selectedYear
    ).sort((a, b) => parseISO(a.date).getTime() - parseISO(b.date).getTime());
  }, [workEntries, selectedYear]);

  const getEmployeeName = (userId: string) => {
    const employee = allEmployees.find((emp) => emp.id === userId);
    return employee ? `${employee.first_name} ${employee.last_name}` : 'Nežinomas darbuotojas';
  };

  return (
    <Card className="mt-8">
      <CardHeader>
        <CardTitle className="flex items-center">
          <LayoutList className="h-6 w-6 mr-2" /> Detalūs nepriskirti objektai ({selectedYear})
        </CardTitle>
        <CardDescription>
          Šioje lentelėje pateikiami visi darbo įrašai, kurie nebuvo priskirti konkrečiam objektui,
          bet turėjo aprašymą, nurodantį atliktą darbą.
        </CardDescription>
      </CardHeader>
      <CardContent>
        {filteredEntries.length === 0 ? (
          <p className="text-gray-600 text-center py-4">
            Nėra nepriskirtų darbo įrašų pasirinktiems metams.
          </p>
        ) : (
          <div className="overflow-x-auto">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Data</TableHead>
                  <TableHead>Darbuotojas</TableHead>
                  <TableHead className="text-right">Valandos</TableHead>
                  <TableHead>Aprašymas</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {filteredEntries.map((entry) => (
                  <TableRow key={entry.id}>
                    <TableCell>{format(parseISO(entry.date), 'yyyy-MM-dd', { locale: lt })}</TableCell>
                    <TableCell>{getEmployeeName(entry.user_id)}</TableCell>
                    <TableCell className="text-right">{entry.hours?.toFixed(1) || '0.0'} val.</TableCell>
                    <TableCell>{entry.description || '-'}</TableCell>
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

export default NoProjectWorkEntriesTable;