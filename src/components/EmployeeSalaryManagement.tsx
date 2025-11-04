import React, { useEffect, useState } from 'react';
import { useSupabase } from '@/components/SessionContextProvider';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Loader2, PlusCircle, Trash2, CalendarIcon } from 'lucide-react';
import { showError, showSuccess } from '@/utils/toast';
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
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from '@/components/ui/popover';
import { Calendar } from '@/components/ui/calendar';
import { cn } from '@/lib/utils';
import { EmployeeSalary, Profile } from '@/types/supabase';
import * as z from 'zod';
import { useForm } from 'react-hook-form'; // Corrected import for useForm
import { zodResolver } from '@hookform/resolvers/zod';
import { useQueryClient } from '@tanstack/react-query';

interface EmployeeSalaryManagementProps {
  employee: Profile;
  onClose: () => void;
}

const salarySchema = z.object({
  hourly_rate: z.preprocess(
    (val) => parseFloat(String(val)),
    z.number().min(0.01, "Valandinis tarifas turi būti didesnis už 0.")
  ),
  effective_date: z.date({
    required_error: "Įsigaliojimo data yra privaloma.",
  }),
});

type SalaryFormValues = z.infer<typeof salarySchema>;

const EmployeeSalaryManagement: React.FC<EmployeeSalaryManagementProps> = ({ employee }) => {
  const { supabase, profile: loggedInUserProfile } = useSupabase();
  const [salaries, setSalaries] = useState<EmployeeSalary[]>([]);
  const [loading, setLoading] = useState(true);
  const [isAdding, setIsAdding] = useState(false);
  const queryClient = useQueryClient();

  const {
    register,
    handleSubmit,
    formState: { errors },
    reset,
    setValue,
    watch,
  } = useForm<SalaryFormValues>({
    resolver: zodResolver(salarySchema),
    defaultValues: {
      hourly_rate: 0,
      effective_date: new Date(),
    },
  });

  const watchedEffectiveDate = watch('effective_date');

  const fetchSalaries = async () => {
    setLoading(true);
    const { data, error } = await supabase
      .from('employee_salaries')
      .select('*')
      .eq('user_id', employee.id)
      .order('effective_date', { ascending: false });

    if (error) {
      console.error('Error fetching employee salaries:', error);
      showError('Nepavyko įkelti darbuotojo atlyginimų istorijos.');
    } else {
      setSalaries(data || []);
    }
    setLoading(false);
  };

  useEffect(() => {
    fetchSalaries();
  }, [employee.id, supabase]);

  const onAddSalarySubmit = async (values: SalaryFormValues) => {
    setIsAdding(true);
    const { error } = await supabase
      .from('employee_salaries')
      .insert({
        user_id: employee.id,
        hourly_rate: values.hourly_rate,
        effective_date: format(values.effective_date, 'yyyy-MM-dd'),
      });

    if (error) {
      console.error('Error adding salary entry:', error);
      showError(error);
    } else {
      showSuccess('Atlyginimo įrašas sėkmingai pridėtas!');
      reset({ hourly_rate: 0, effective_date: new Date() });
      fetchSalaries();
      queryClient.invalidateQueries({ queryKey: ['employeeSalaries'] });
      queryClient.invalidateQueries({ queryKey: ['companyWorkEntries'] });
    }
    setIsAdding(false);
  };

  const handleDeleteSalary = async (salaryId: string) => {
    const { error } = await supabase
      .from('employee_salaries')
      .delete()
      .eq('id', salaryId);

    if (error) {
      console.error('Error deleting salary entry:', error);
      showError(error);
    } else {
      showSuccess('Atlyginimo įrašas sėkmingai ištrintas!');
      fetchSalaries();
      queryClient.invalidateQueries({ queryKey: ['employeeSalaries'] });
      queryClient.invalidateQueries({ queryKey: ['companyWorkEntries'] });
    }
  };

  const canManageSalaries = loggedInUserProfile && (loggedInUserProfile.role === 'admin' || loggedInUserProfile.role === 'manager');

  if (loading) {
    return (
      <div className="flex items-center justify-center p-8">
        <Loader2 className="h-6 w-6 animate-spin text-blue-600 mr-2" />
        <p className="text-gray-600">Kraunama atlyginimų istorija...</p>
      </div>
    );
  }

  return (
    <Card className="border-none shadow-none">
      <CardHeader>
        <CardTitle className="text-2xl font-bold text-gray-800">
          {employee.first_name} {employee.last_name} atlyginimų istorija
        </CardTitle>
        <p className="text-sm text-muted-foreground">
          Įdarbinimo data: {employee.start_date ? format(parseISO(employee.start_date), 'yyyy-MM-dd', { locale: lt }) : 'Nenurodyta'}
        </p>
      </CardHeader>
      <CardContent className="space-y-6">
        {canManageSalaries && (
          <form onSubmit={handleSubmit(onAddSalarySubmit)} className="space-y-4 p-4 border rounded-md bg-gray-50">
            <h3 className="text-lg font-semibold">Pridėti naują atlyginimo įrašą</h3>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div>
                <Label htmlFor="hourly_rate">Valandinis tarifas (€)</Label>
                <Input
                  id="hourly_rate"
                  type="number"
                  step="0.01"
                  placeholder="pvz., 10.50"
                  {...register('hourly_rate')}
                  className="mt-1"
                  disabled={isAdding}
                />
                {errors.hourly_rate && <p className="text-red-500 text-sm mt-1">{errors.hourly_rate.message}</p>}
              </div>
              <div>
                <Label htmlFor="effective_date">Įsigaliojimo data</Label>
                <Popover>
                  <PopoverTrigger asChild>
                    <Button
                      variant={"outline"}
                      className={cn(
                        "w-full justify-start text-left font-normal mt-1",
                        !watchedEffectiveDate && "text-muted-foreground"
                      )}
                      disabled={isAdding}
                    >
                      <CalendarIcon className="mr-2 h-4 w-4" />
                      {watchedEffectiveDate ? format(watchedEffectiveDate, "yyyy-MM-dd") : <span>Pasirinkite datą</span>}
                    </Button>
                  </PopoverTrigger>
                  <PopoverContent className="w-auto p-0">
                    <Calendar
                      mode="single"
                      selected={watchedEffectiveDate}
                      onSelect={(date) => setValue('effective_date', date || new Date())}
                      initialFocus
                      locale={lt}
                    />
                  </PopoverContent>
                </Popover>
                {errors.effective_date && <p className="text-red-500 text-sm mt-1">{errors.effective_date.message}</p>}
              </div>
            </div>
            <Button type="submit" disabled={isAdding}>
              {isAdding ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <PlusCircle className="mr-2 h-4 w-4" />}
              Pridėti įrašą
            </Button>
          </form>
        )}

        {salaries.length === 0 ? (
          <p className="text-gray-600 text-center py-4">Nėra atlyginimų istorijos įrašų.</p>
        ) : (
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Valandinis tarifas</TableHead>
                <TableHead>Įsigaliojimo data</TableHead>
                <TableHead>Pridėjimo data</TableHead>
                {canManageSalaries && <TableHead className="w-[100px] text-right">Veiksmai</TableHead>}
              </TableRow>
            </TableHeader>
            <TableBody>
              {salaries.map((salary) => (
                <TableRow key={salary.id}>
                  <TableCell className="font-medium">{salary.hourly_rate.toFixed(2)} €</TableCell>
                  <TableCell>{format(parseISO(salary.effective_date), 'yyyy-MM-dd', { locale: lt })}</TableCell>
                  <TableCell>{format(parseISO(salary.created_at), 'yyyy-MM-dd HH:mm', { locale: lt })}</TableCell>
                  {canManageSalaries && (
                    <TableCell className="text-right">
                      <AlertDialog>
                        <AlertDialogTrigger asChild>
                          <Button variant="destructive" size="sm" disabled={isAdding}>
                            <Trash2 className="h-4 w-4" />
                          </Button>
                        </AlertDialogTrigger>
                        <AlertDialogContent>
                          <AlertDialogHeader>
                            <AlertDialogTitle>Ar tikrai norite ištrinti?</AlertDialogTitle>
                            <AlertDialogDescription>
                              Šis veiksmas negali būti atšauktas. Tai visam laikui ištrins atlyginimo įrašą.
                            </AlertDialogDescription>
                          </AlertDialogHeader>
                          <AlertDialogFooter>
                            <AlertDialogCancel>Atšaukti</AlertDialogCancel>
                            <AlertDialogAction onClick={() => handleDeleteSalary(salary.id)}>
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
        )}
      </CardContent>
    </Card>
  );
};

export default EmployeeSalaryManagement;