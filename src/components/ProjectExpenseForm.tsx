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
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { ProjectExpense } from '@/types/supabase'; // Import ProjectExpense type

const expenseFormSchema = z.object({
  date: z.date({ required_error: "Data yra privaloma." }),
  amount: z.preprocess(
    (val) => parseFloat(String(val)),
    z.number().min(0.01, "Suma turi būti didesnė už 0.")
  ),
  category: z.string().min(1, "Kategorija yra privaloma."),
  customCategory: z.string().optional(),
}).superRefine((data, ctx) => {
  if (data.category === 'custom' && (!data.customCategory || data.customCategory.trim() === '')) {
    ctx.addIssue({
      code: z.ZodIssueCode.custom,
      message: "Pasirinkus 'Kita', privaloma įvesti kategorijos pavadinimą.",
      path: ['customCategory'],
    });
  }
});

type ExpenseFormValues = z.infer<typeof expenseFormSchema>;

interface ProjectExpenseFormProps {
  projectId: string;
  onExpenseAdded: (newExpense: ProjectExpense) => void; // Updated signature
  onCancel: () => void;
}

const ProjectExpenseForm: React.FC<ProjectExpenseFormProps> = ({ projectId, onExpenseAdded, onCancel }) => {
  const { supabase, effectiveCompanyId } = useSupabase();
  const queryClient = useQueryClient();

  const {
    register,
    handleSubmit,
    formState: { errors, isSubmitting },
    setValue,
    watch,
    reset,
  } = useForm<ExpenseFormValues>({
    resolver: zodResolver(expenseFormSchema),
    defaultValues: {
      date: new Date(),
      amount: 0,
      category: 'material',
      customCategory: '',
    },
  });

  const watchedDate = watch('date');
  const watchedCategory = watch('category');

  const addExpenseMutation = useMutation({
    mutationFn: async (values: ExpenseFormValues) => {
      const categoryToSave = values.category === 'custom' ? values.customCategory : values.category;

      const { data, error } = await supabase
        .from('project_expenses')
        .insert({
          project_id: projectId,
          date: format(values.date, 'yyyy-MM-dd'),
          amount: values.amount,
          category: categoryToSave || '',
        })
        .select('*') // Select the newly inserted row to get its ID and other fields
        .single();

      if (error) throw error;
      return data; // Return the full new expense object
    },
    onSuccess: (newExpense) => {
      showSuccess('Išlaida sėkmingai pridėta!');
      queryClient.invalidateQueries({ queryKey: ['allProjectExpenses', projectId] });
      queryClient.invalidateQueries({ queryKey: ['projects', effectiveCompanyId] });
      queryClient.invalidateQueries({ queryKey: ['projectWorkEntriesHistorical', projectId] });
      reset({
        date: new Date(),
        amount: 0,
        category: 'material',
        customCategory: '',
      });
      onExpenseAdded(newExpense); // Pass the new expense object
    },
    onError: (err) => {
      console.error('Klaida pridedant išlaidą:', err);
      showError(err);
    },
  });

  const onSubmit = async (values: ExpenseFormValues) => {
    await addExpenseMutation.mutateAsync(values);
  };

  return (
    <form onSubmit={handleSubmit(onSubmit)} className="space-y-4">
      <div>
        <Label htmlFor="expense-date">Data *</Label>
        <Popover>
          <PopoverTrigger asChild>
            <Button
              variant={"outline"}
              className={cn(
                "w-full justify-start text-left font-normal mt-1",
                !watchedDate && "text-muted-foreground"
              )}
              disabled={isSubmitting}
            >
              <CalendarIcon className="mr-2 h-4 w-4" />
              {watchedDate ? format(watchedDate, "yyyy-MM-dd", { locale: lt }) : <span>Pasirinkite datą</span>}
            </Button>
          </PopoverTrigger>
          <PopoverContent className="w-auto p-0">
            <Calendar
              mode="single"
              selected={watchedDate || undefined}
              onSelect={(date) => setValue('date', date || new Date())}
              initialFocus
              locale={lt}
            />
          </PopoverContent>
        </Popover>
        {errors.date && <p className="text-red-500 text-sm mt-1">{errors.date.message}</p>}
      </div>
      <div>
        <Label htmlFor="expense-amount">Suma (€) *</Label>
        <Input
          id="expense-amount"
          type="number"
          step="0.01"
          placeholder="0.00"
          {...register('amount', { valueAsNumber: true })}
          className="mt-1"
          disabled={isSubmitting}
        />
        {errors.amount && <p className="text-red-500 text-sm mt-1">{errors.amount.message}</p>}
      </div>
      <div>
        <Label htmlFor="expense-category">Kategorija *</Label>
        <Select
          value={watchedCategory}
          onValueChange={(value) => {
            setValue('category', value);
            if (value !== 'custom') {
              setValue('customCategory', '');
            }
          }}
          disabled={isSubmitting}
        >
          <SelectTrigger id="expense-category" className="w-full mt-1">
            <SelectValue placeholder="Pasirinkite kategoriją" />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="material">Medžiagos</SelectItem>
            <SelectItem value="custom">Kita (įvesti ranka)</SelectItem>
          </SelectContent>
        </Select>
        {errors.category && <p className="text-red-500 text-sm mt-1">{errors.category.message}</p>}
      </div>
      {watchedCategory === 'custom' && (
        <div>
          <Label htmlFor="custom-category-input">Įveskite kategorijos pavadinimą *</Label>
          <Input
            id="custom-category-input"
            placeholder="Įveskite kategoriją (pvz., 'Degalai', 'Įrankiai')"
            {...register('customCategory')}
            className="mt-1"
            disabled={isSubmitting}
          />
          {errors.customCategory && <p className="text-red-500 text-sm mt-1">{errors.customCategory.message}</p>}
        </div>
      )}
      <div className="flex justify-end space-x-2 mt-4">
        <Button type="button" variant="outline" onClick={onCancel} disabled={isSubmitting}>
          Atšaukti
        </Button>
        <Button type="submit" disabled={isSubmitting}>
          {isSubmitting ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : 'Pridėti išlaidą'}
        </Button>
      </div>
    </form>
  );
};

export default ProjectExpenseForm;