import React from 'react';
import { useQueryClient, useMutation } from '@tanstack/react-query';
import { useSupabase } from '@/components/SessionContextProvider';
import { ProjectExpense } from '@/types/supabase';
import { format, parseISO } from 'date-fns';
import { lt } from 'date-fns/locale';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table';
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from '@/components/ui/card';
import { Loader2, Trash2 } from 'lucide-react';
import { showError, showSuccess } from '@/utils/toast';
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
import { Button } from '@/components/ui/button';
import ProjectExpenseForm from '@/components/ProjectExpenseForm';

interface ProjectExpensesTabProps {
  projectId: string;
  canManage: boolean;
  expenses: ProjectExpense[]; // NEW: Receive expenses as a prop
  onLocalProjectUpdate: (expenseChange: { type: 'add'; expense: ProjectExpense } | { type: 'delete'; expenseId: string }) => void;
}

const ProjectExpensesTab: React.FC<ProjectExpensesTabProps> = ({ projectId, canManage, expenses, onLocalProjectUpdate }) => {
  const { supabase, effectiveCompanyId } = useSupabase(); // Added supabase here
  const queryClient = useQueryClient();

  // Removed useQuery for expenses, now using the prop

  const deleteExpenseMutation = useMutation({
    mutationFn: async (expenseId: string) => {
      const { error } = await supabase // Use supabase from useSupabase()
        .from('project_expenses')
        .delete()
        .eq('id', expenseId);
      if (error) throw error;
      return expenseId;
    },
    onSuccess: (deletedExpenseId) => {
      showSuccess('Išlaida sėkmingai ištrinta!');
      queryClient.invalidateQueries({ queryKey: ['allProjectExpenses', projectId] });
      queryClient.invalidateQueries({ queryKey: ['projects', effectiveCompanyId] });
      queryClient.invalidateQueries({ queryKey: ['projectWorkEntriesHistorical', projectId] });
      onLocalProjectUpdate({ type: 'delete', expenseId: deletedExpenseId }); // Call local update
    },
    onError: (err) => {
      console.error('Klaida trinant išlaidą:', err);
      showError(err);
    },
  });

  const handleExpenseAdded = (newExpense: ProjectExpense) => {
    console.log('Expense added, refreshing data...');
    onLocalProjectUpdate({ type: 'add', expense: newExpense }); // Call local update
  };

  const getCategoryDisplayName = (category: string) => {
    switch (category) {
      case 'material':
        return 'Medžiagos';
      case 'other':
        return 'Kitos išlaidos';
      default:
        return category;
    }
  };

  // No longer need isLoading or error from useQuery, but we can check if expenses prop is empty
  const isLoading = deleteExpenseMutation.isPending; // Use mutation pending state for loading indicator

  if (isLoading) { // This will show loading when deleting
    return (
      <div className="flex items-center justify-center min-h-[200px]">
        <Loader2 className="h-8 w-8 animate-spin text-blue-600 mr-2" />
        <p className="text-lg text-gray-600">Kraunamos išlaidos...</p>
      </div>
    );
  }

  // No direct error state from useQuery, but mutation errors are handled by showError

  return (
    <div className="space-y-6">
      {canManage && (
        <Card>
          <CardHeader>
            <CardTitle>Pridėti naują išlaidą</CardTitle>
            <CardDescription>Įveskite naujos išlaidos informaciją.</CardDescription>
          </CardHeader>
          <CardContent>
            <ProjectExpenseForm projectId={projectId} onExpenseAdded={handleExpenseAdded} onCancel={() => {}} />
          </CardContent>
        </Card>
      )}

      <Card>
        <CardHeader>
          <CardTitle>Visos išlaidos</CardTitle>
        </CardHeader>
        <CardContent>
          {expenses.length === 0 ? (
            <p className="text-gray-600 text-center py-4">Nėra registruotų išlaidų šiam projektui.</p>
          ) : (
            <div className="overflow-x-auto">
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Data</TableHead>
                    <TableHead>Kategorija</TableHead>
                    <TableHead className="text-right">Suma</TableHead>
                    {canManage && <TableHead className="w-[80px] text-right">Veiksmai</TableHead>}
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {expenses.map((expense) => (
                    <TableRow key={expense.id}>
                      <TableCell>{format(parseISO(expense.date), 'yyyy-MM-dd', { locale: lt })}</TableCell>
                      <TableCell className="capitalize">
                        {getCategoryDisplayName(expense.category)}
                      </TableCell>
                      <TableCell className="text-right">{expense.amount.toFixed(2)} €</TableCell>
                      {canManage && (
                        <TableCell className="text-right">
                          <AlertDialog>
                            <AlertDialogTrigger asChild>
                              <Button variant="destructive" size="sm" disabled={deleteExpenseMutation.isPending}>
                                <Trash2 className="h-4 w-4" />
                              </Button>
                            </AlertDialogTrigger>
                            <AlertDialogContent>
                              <AlertDialogHeader>
                                <AlertDialogTitle>Ar tikrai norite ištrinti?</AlertDialogTitle>
                                <AlertDialogDescription>
                                  Šis veiksmas negali būti atšauktas. Tai visam laikui ištrins išlaidą.
                                </AlertDialogDescription>
                              </AlertDialogHeader>
                              <AlertDialogFooter>
                                <AlertDialogCancel>Atšaukti</AlertDialogCancel>
                                <AlertDialogAction onClick={() => deleteExpenseMutation.mutate(expense.id)}>
                                  Ištrinti
                                </AlertDialogAction>
                              </AlertDialogFooter>
                            </AlertDialogContent>
                          </AlertDialog>
                        </TableCell>
                      )}
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </div>
          )}
        </CardContent>
      </Card>
    </div>
  );
};

export default ProjectExpensesTab;