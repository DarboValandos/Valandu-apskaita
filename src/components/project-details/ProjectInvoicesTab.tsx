import React from 'react';
import { useQueryClient, useMutation } from '@tanstack/react-query';
import { useSupabase } from '@/components/SessionContextProvider';
import { ProjectInvoice } from '@/types/supabase';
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
import ProjectInvoiceForm from '@/components/project-details/ProjectInvoiceForm';

interface ProjectInvoicesTabProps {
  projectId: string;
  canManage: boolean;
  invoices: ProjectInvoice[]; // Receive invoices as a prop
  onLocalProjectUpdate: (invoiceChange: { type: 'add'; invoice: ProjectInvoice } | { type: 'delete'; invoiceId: string }) => void;
}

const ProjectInvoicesTab: React.FC<ProjectInvoicesTabProps> = ({ projectId, canManage, invoices, onLocalProjectUpdate }) => {
  const { supabase, effectiveCompanyId } = useSupabase();
  const queryClient = useQueryClient();

  const deleteInvoiceMutation = useMutation({
    mutationFn: async (invoiceId: string) => {
      const { error } = await supabase
        .from('project_invoices')
        .delete()
        .eq('id', invoiceId);
      if (error) throw error;
      return invoiceId;
    },
    onSuccess: (deletedInvoiceId) => {
      showSuccess('Aktavimas sėkmingai ištrintas!');
      queryClient.invalidateQueries({ queryKey: ['allProjectInvoices', projectId] });
      queryClient.invalidateQueries({ queryKey: ['projects', effectiveCompanyId] });
      queryClient.invalidateQueries({ queryKey: ['yearlyFinancialData'] }); // Invalidate yearly overview
      onLocalProjectUpdate({ type: 'delete', invoiceId: deletedInvoiceId });
    },
    onError: (err) => {
      console.error('Klaida trinant aktavimą:', err);
      showError(err);
    },
  });

  const handleInvoiceAdded = (newInvoice: ProjectInvoice) => {
    console.log('Invoice added, refreshing data...');
    onLocalProjectUpdate({ type: 'add', invoice: newInvoice });
  };

  const isLoading = deleteInvoiceMutation.isPending;

  if (isLoading) {
    return (
      <div className="flex items-center justify-center min-h-[200px]">
        <Loader2 className="h-8 w-8 animate-spin text-blue-600 mr-2" />
        <p className="text-lg text-gray-600">Kraunami aktavimo duomenys...</p>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      {canManage && (
        <Card>
          <CardHeader>
            <CardTitle>Pridėti naują aktavimą</CardTitle>
            <CardDescription>Įveskite naujo aktavimo informaciją.</CardDescription>
          </CardHeader>
          <CardContent>
            <ProjectInvoiceForm projectId={projectId} onInvoiceAdded={handleInvoiceAdded} onCancel={() => {}} />
          </CardContent>
        </Card>
      )}

      <Card>
        <CardHeader>
          <CardTitle>Visi aktavimai</CardTitle>
        </CardHeader>
        <CardContent>
          {invoices.length === 0 ? (
            <p className="text-gray-600 text-center py-4">Nėra registruotų aktavimų šiam projektui.</p>
          ) : (
            <div className="overflow-x-auto">
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Data</TableHead>
                    <TableHead className="text-right">Suma</TableHead>
                    {canManage && <TableHead className="w-[80px] text-right">Veiksmai</TableHead>}
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {invoices.map((invoice) => (
                    <TableRow key={invoice.id}>
                      <TableCell>{format(parseISO(invoice.invoice_date), 'yyyy-MM-dd', { locale: lt })}</TableCell>
                      <TableCell className="text-right">{invoice.amount.toFixed(2)} €</TableCell>
                      {canManage && (
                        <TableCell className="text-right">
                          <AlertDialog>
                            <AlertDialogTrigger asChild>
                              <Button variant="destructive" size="sm" disabled={deleteInvoiceMutation.isPending}>
                                <Trash2 className="h-4 w-4" />
                              </Button>
                            </AlertDialogTrigger>
                            <AlertDialogContent>
                              <AlertDialogHeader>
                                <AlertDialogTitle>Ar tikrai norite ištrinti?</AlertDialogTitle>
                                <AlertDialogDescription>
                                  Šis veiksmas negali būti atšauktas. Tai visam laikui ištrins aktavimo įrašą.
                                </AlertDialogDescription>
                              </AlertDialogHeader>
                              <AlertDialogFooter>
                                <AlertDialogCancel>Atšaukti</AlertDialogCancel>
                                <AlertDialogAction onClick={() => deleteInvoiceMutation.mutate(invoice.id)}>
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

export default ProjectInvoicesTab;