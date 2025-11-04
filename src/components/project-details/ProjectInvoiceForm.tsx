import React from 'react';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import * as z from 'zod';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import { Calendar } from '@/components/ui/calendar';
import { cn } from '@/lib/utils';
import { CalendarIcon, Loader2 } from 'lucide-react';
import { format } from 'date-fns';
import { lt } from 'date-fns/locale';
import { useSupabase } from '@/components/SessionContextProvider';
import { showError, showSuccess } from '@/utils/toast';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { ProjectInvoice } from '@/types/supabase';

const invoiceFormSchema = z.object({
  invoice_date: z.date({ required_error: "Data yra privaloma." }),
  amount: z.preprocess(
    (val) => parseFloat(String(val)),
    z.number().min(0.01, "Suma turi būti didesnė už 0.")
  ),
});

type InvoiceFormValues = z.infer<typeof invoiceFormSchema>;

interface ProjectInvoiceFormProps {
  projectId: string;
  onInvoiceAdded: (newInvoice: ProjectInvoice) => void;
  onCancel: () => void;
}

const ProjectInvoiceForm: React.FC<ProjectInvoiceFormProps> = ({ projectId, onInvoiceAdded, onCancel }) => {
  const { supabase, session, effectiveCompanyId } = useSupabase();
  const queryClient = useQueryClient();

  const {
    register,
    handleSubmit,
    formState: { errors, isSubmitting },
    setValue,
    watch,
    reset,
  } = useForm<InvoiceFormValues>({
    resolver: zodResolver(invoiceFormSchema),
    defaultValues: {
      invoice_date: new Date(),
      amount: 0,
    },
  });

  const watchedInvoiceDate = watch('invoice_date');

  const addInvoiceMutation = useMutation({
    mutationFn: async (values: InvoiceFormValues) => {
      if (!session?.user) throw new Error('Vartotojas neprisijungęs.');

      const { data, error } = await supabase
        .from('project_invoices')
        .insert({
          project_id: projectId,
          invoice_date: format(values.invoice_date, 'yyyy-MM-dd'),
          amount: values.amount,
          created_by_user_id: session.user.id,
        })
        .select('*')
        .single();

      if (error) throw error;
      return data;
    },
    onSuccess: (newInvoice) => {
      showSuccess('Aktavimas sėkmingai pridėtas!');
      queryClient.invalidateQueries({ queryKey: ['allProjectInvoices', projectId] });
      queryClient.invalidateQueries({ queryKey: ['projects', effectiveCompanyId] });
      queryClient.invalidateQueries({ queryKey: ['yearlyFinancialData'] }); // Invalidate yearly overview
      reset({
        invoice_date: new Date(),
        amount: 0,
      });
      onInvoiceAdded(newInvoice);
    },
    onError: (err) => {
      console.error('Klaida pridedant aktavimą:', err);
      showError(err);
    },
  });

  const onSubmit = async (values: InvoiceFormValues) => {
    await addInvoiceMutation.mutateAsync(values);
  };

  return (
    <form onSubmit={handleSubmit(onSubmit)} className="space-y-4">
      <div>
        <Label htmlFor="invoice-date">Data *</Label>
        <Popover>
          <PopoverTrigger asChild>
            <Button
              variant={"outline"}
              className={cn(
                "w-full justify-start text-left font-normal mt-1",
                !watchedInvoiceDate && "text-muted-foreground"
              )}
              disabled={isSubmitting}
            >
              <CalendarIcon className="mr-2 h-4 w-4" />
              {watchedInvoiceDate ? format(watchedInvoiceDate, "yyyy-MM-dd", { locale: lt }) : <span>Pasirinkite datą</span>}
            </Button>
          </PopoverTrigger>
          <PopoverContent className="w-auto p-0">
            <Calendar
              mode="single"
              selected={watchedInvoiceDate || undefined}
              onSelect={(date) => setValue('invoice_date', date || new Date())}
              initialFocus
              locale={lt}
            />
          </PopoverContent>
        </Popover>
        {errors.invoice_date && <p className="text-red-500 text-sm mt-1">{errors.invoice_date.message}</p>}
      </div>
      <div>
        <Label htmlFor="invoice-amount">Suma (€) *</Label>
        <Input
          id="invoice-amount"
          type="number"
          step="0.01"
          placeholder="0.00"
          {...register('amount', { valueAsNumber: true })}
          className="mt-1"
          disabled={isSubmitting}
        />
        {errors.amount && <p className="text-red-500 text-sm mt-1">{errors.amount.message}</p>}
      </div>
      <div className="flex justify-end space-x-2 mt-4">
        <Button type="button" variant="outline" onClick={onCancel} disabled={isSubmitting}>
          Atšaukti
        </Button>
        <Button type="submit" disabled={isSubmitting}>
          {isSubmitting ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : 'Pridėti aktavimą'}
        </Button>
      </div>
    </form>
  );
};

export default ProjectInvoiceForm;