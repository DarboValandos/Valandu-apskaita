import React, { useEffect } from 'react';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import * as z from 'zod';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Loader2, CalendarIcon, XCircle } from 'lucide-react';
import { Company, Profile } from '@/types/supabase';
import { getRoleDisplayName } from '@/lib/utils';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import { Calendar } from '@/components/ui/calendar';
import { cn } from '@/lib/utils';
import { format, parseISO } from 'date-fns';
import { lt } from 'date-fns/locale';

const employeeFormSchema = z.object({
  first_name: z.string().min(1, "Vardas yra privalomas."),
  last_name: z.string().min(1, "Pavardė yra privaloma."),
  email: z.string().email("Neteisingas el. pašto formatas."),
  role: z.enum(['employee', 'manager', 'admin'], {
    errorMap: () => ({ message: "Neteisinga rolė." }),
  }),
  job_title: z.string().nullable(),
  phone_number: z.string().min(1, "Telefono numeris yra privalomas."),
  company_id: z.string().optional(),
  start_date: z.date().nullable().optional(),
  termination_date: z.date().nullable().optional(), // NEW: Atleidimo data
  hourly_rate: z.preprocess(
    (val) => (val === '' ? null : parseFloat(String(val))),
    z.number().nullable().refine(val => val === null || val >= 0, {
      message: "Valandinis tarifas negali būti neigiamas.",
    })
  ).optional(), // Make it optional for existing employees
  password: z.string().min(6, "Slaptažodis turi būti bent 6 simbolių ilgio.").optional().or(z.literal('')),
  confirmPassword: z.string().optional().or(z.literal('')),
}).refine((data) => {
  if (data.password || data.confirmPassword) {
    return data.password === data.confirmPassword;
  }
  return true;
}, {
  message: "Slaptažodžiai nesutampa.",
  path: ["confirmPassword"],
});

export type EmployeeFormValues = z.infer<typeof employeeFormSchema>;

interface EmployeeFormProps {
  initialData?: Profile | null;
  onSubmit: (values: EmployeeFormValues) => void;
  onCancel: () => void;
  isNewEmployee: boolean;
  currentUserRole: string;
  companies?: Company[];
}

const EmployeeForm = React.memo<EmployeeFormProps>(({
  initialData,
  onSubmit,
  onCancel,
  isNewEmployee,
  currentUserRole,
  companies,
}) => {
  const {
    register,
    handleSubmit,
    formState: { errors, isSubmitting },
    reset,
    setValue,
    watch,
  } = useForm<EmployeeFormValues>({
    resolver: zodResolver(employeeFormSchema),
    defaultValues: {
      first_name: '',
      last_name: '',
      email: '',
      role: 'employee',
      job_title: '',
      phone_number: '',
      company_id: '',
      start_date: null,
      termination_date: null, // NEW: Default to null
      hourly_rate: null,
      password: '',
      confirmPassword: '',
    },
  });

  const watchedCompanyId = watch('company_id');
  const watchedStartDate = watch('start_date');
  const watchedTerminationDate = watch('termination_date'); // NEW: Watch termination date
  const watchedRole = watch('role');

  useEffect(() => {
    console.log('EmployeeForm: useEffect for initialData triggered. initialData:', initialData);
    if (initialData) {
      reset({
        first_name: initialData.first_name || '',
        last_name: initialData.last_name || '',
        email: initialData.email || '',
        role: initialData.role as 'employee' | 'manager' | 'admin',
        job_title: initialData.job_title || '',
        phone_number: initialData.phone_number || '',
        company_id: initialData.company_id || '',
        start_date: initialData.start_date ? parseISO(initialData.start_date) : null,
        termination_date: initialData.termination_date ? parseISO(initialData.termination_date) : null, // NEW: Initialize termination date
        hourly_rate: null, // Always reset hourly_rate to null for existing employees
        password: '',
        confirmPassword: '',
      });
    } else {
      reset();
      if (isNewEmployee && currentUserRole === 'admin') {
        setValue('company_id', '');
      }
      setValue('start_date', null);
      setValue('termination_date', null); // NEW: Reset termination date
      setValue('phone_number', '');
      setValue('hourly_rate', null);
      if (currentUserRole === 'manager') {
        setValue('role', 'employee');
      } else {
        setValue('role', 'employee');
      }
    }
  }, [initialData, reset, isNewEmployee, currentUserRole, setValue]); // Removed errors from dependencies

  const handleInternalSubmit = (values: EmployeeFormValues) => {
    console.log('EmployeeForm: handleInternalSubmit function CALLED with values:', values);
    onSubmit(values);
  };

  const onError = (errors: any, e: any) => {
    console.error('EmployeeForm: Form validation errors caught by onError:', errors);
    console.error('EmployeeForm: Form submission event:', e);
    // Optionally, display a generic error message to the user
    // showError('Nepavyko išsaugoti: patikrinkite įvestus duomenis.');
  };

  const getSelectableRoles = () => {
    const roles: Array<'employee' | 'manager' | 'admin'> = [];
    if (currentUserRole === 'admin') {
      roles.push('employee', 'manager', 'admin');
    } else if (currentUserRole === 'manager') {
      roles.push('employee', 'manager');
    } else if (currentUserRole === 'employee') {
      if (initialData) {
        roles.push(initialData.role as 'employee' | 'manager' | 'admin');
      }
    }
    return roles;
  };

  const selectableRoles = getSelectableRoles();

  // Determine if hourly_rate field should be shown
  const showHourlyRateField = isNewEmployee || (currentUserRole === 'admin' || currentUserRole === 'manager');

  return (
    <form onSubmit={handleSubmit(handleInternalSubmit, onError)} className="space-y-4">
      <div>
        <Label htmlFor="first_name">Vardas</Label>
        <Input
          id="first_name"
          placeholder="Vardas"
          {...register('first_name')}
          className="mt-1"
          disabled={isSubmitting}
        />
        {errors.first_name && <p className="text-red-500 text-sm mt-1">{errors.first_name.message}</p>}
      </div>
      <div>
        <Label htmlFor="last_name">Pavardė</Label>
        <Input
          id="last_name"
          placeholder="Pavardė"
          {...register('last_name')}
          className="mt-1"
          disabled={isSubmitting}
        />
        {errors.last_name && <p className="text-red-500 text-sm mt-1">{errors.last_name.message}</p>}
      </div>
      <div>
        <Label htmlFor="email">El. paštas</Label>
        <Input
          id="email"
          type="email"
          placeholder="el.paštas@imone.lt"
          {...register('email')}
          className="mt-1"
          disabled={isSubmitting || !isNewEmployee}
        />
        {errors.email && <p className="text-red-500 text-sm mt-1">{errors.email.message}</p>}
      </div>
      <div>
        <Label htmlFor="role">Rolė</Label>
        <Select
          value={watchedRole}
          onValueChange={(value: 'employee' | 'manager' | 'admin') => setValue('role', value)}
          disabled={isSubmitting || (currentUserRole === 'manager' && initialData?.role === 'admin')}
        >
          <SelectTrigger id="role" className="w-full mt-1">
            <SelectValue placeholder="Pasirinkite rolę" />
          </SelectTrigger>
          <SelectContent>
            {selectableRoles.map(role => (
              <SelectItem key={role} value={role}>
                {getRoleDisplayName(role)}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
        {errors.role && <p className="text-red-500 text-sm mt-1">{errors.role.message}</p>}
      </div>
      <div>
        <Label htmlFor="job_title">Pareigos (neprivaloma)</Label>
        <Input
          id="job_title"
          placeholder="Pareigos"
          {...register('job_title')}
          className="mt-1"
          disabled={isSubmitting}
        />
        {errors.job_title && <p className="text-red-500 text-sm mt-1">{errors.job_title.message}</p>}
      </div>
      <div>
        <Label htmlFor="phone_number">Telefono numeris</Label>
        <Input
          id="phone_number"
          type="tel"
          placeholder="+3706XXXXXXX"
          {...register('phone_number')}
          className="mt-1"
          disabled={isSubmitting}
        />
        {errors.phone_number && <p className="text-red-500 text-sm mt-1">{errors.phone_number.message}</p>}
      </div>

      {currentUserRole === 'admin' && companies && (
        <div>
          <Label htmlFor="company_id">Įmonė</Label>
          <Select
            onValueChange={(value) => setValue('company_id', value)}
            disabled={isSubmitting}
            value={watchedCompanyId || ''}
          >
            <SelectTrigger id="company_id" className="w-full mt-1">
              <SelectValue placeholder="Pasirinkite įmonę" />
            </SelectTrigger>
            <SelectContent>
              {companies.map((company) => (
                <SelectItem key={company.id} value={company.id}>
                  {company.name}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
          {errors.company_id && <p className="text-red-500 text-sm mt-1">{errors.company_id.message}</p>}
        </div>
      )}

      <div>
        <Label htmlFor="start_date">Įdarbinimo data (neprivaloma)</Label>
        <Popover>
          <PopoverTrigger asChild>
            <Button
              variant={"outline"}
              className={cn(
                "w-full justify-start text-left font-normal mt-1",
                !watchedStartDate && "text-muted-foreground"
              )}
              disabled={isSubmitting}
            >
              <CalendarIcon className="mr-2 h-4 w-4" />
              {watchedStartDate ? format(watchedStartDate, "yyyy-MM-dd", { locale: lt }) : <span>Pasirinkite datą</span>}
            </Button>
          </PopoverTrigger>
          <PopoverContent className="w-auto p-0">
            <Calendar
              mode="single"
              selected={watchedStartDate || undefined}
              onSelect={(date) => setValue('start_date', date)}
              initialFocus
              locale={lt}
            />
          </PopoverContent>
        </Popover>
        {errors.start_date && <p className="text-red-500 text-sm mt-1">{errors.start_date.message}</p>}
      </div>

      {/* NEW: Termination Date Field */}
      <div>
        <Label htmlFor="termination_date">Atleidimo data (neprivaloma)</Label>
        <Popover>
          <PopoverTrigger asChild>
            <Button
              variant={"outline"}
              className={cn(
                "w-full justify-start text-left font-normal mt-1",
                !watchedTerminationDate && "text-muted-foreground"
              )}
              disabled={isSubmitting}
            >
              <CalendarIcon className="mr-2 h-4 w-4" />
              {watchedTerminationDate ? format(watchedTerminationDate, "yyyy-MM-dd", { locale: lt }) : <span>Pasirinkite datą</span>}
              {watchedTerminationDate && (
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  className="ml-2 h-auto p-1"
                  onClick={() => setValue('termination_date', null)}
                  disabled={isSubmitting}
                >
                  <XCircle className="h-4 w-4 text-muted-foreground" />
                  <span className="sr-only">Išvalyti datą</span>
                </Button>
              )}
            </Button>
          </PopoverTrigger>
          <PopoverContent className="w-auto p-0">
            <Calendar
              mode="single"
              selected={watchedTerminationDate || undefined}
              onSelect={(date) => setValue('termination_date', date)}
              initialFocus
              locale={lt}
            />
          </PopoverContent>
        </Popover>
        {errors.termination_date && <p className="text-red-500 text-sm mt-1">{errors.termination_date.message}</p>}
      </div>

      {showHourlyRateField && (
        <div>
          <Label htmlFor="hourly_rate">Valandinis tarifas (€) (neprivaloma)</Label>
          <Input
            id="hourly_rate"
            type="number"
            step="0.01"
            placeholder="pvz., 10.50"
            {...register('hourly_rate')}
            className="mt-1"
            disabled={isSubmitting}
          />
          {errors.hourly_rate && <p className="text-red-500 text-sm mt-1">{errors.hourly_rate.message}</p>}
        </div>
      )}

      {(isNewEmployee || initialData) && (
        <>
          <div className="border-t pt-4 mt-4">
            <h4 className="text-md font-semibold mb-2">Slaptažodis {isNewEmployee ? '' : '(palikite tuščią, jei nenorite keisti)'}</h4>
            <div>
              <Label htmlFor="password">Slaptažodis</Label>
              <Input
                id="password"
                type="password"
                {...register('password')}
                className="mt-1"
                disabled={isSubmitting}
              />
              {errors.password && <p className="text-red-500 text-sm mt-1">{errors.password.message}</p>}
            </div>
            <div>
              <Label htmlFor="confirmPassword">Patvirtinti slaptažodį</Label>
              <Input
                id="confirmPassword"
                type="password"
                {...register('confirmPassword')}
                className="mt-1"
                disabled={isSubmitting}
              />
              {errors.confirmPassword && <p className="text-red-500 text-sm mt-1">{errors.confirmPassword.message}</p>}
            </div>
          </div>
        </>
      )}

      <div className="flex flex-col sm:flex-row sm:justify-end gap-2 mt-4">
        <Button type="button" variant="outline" onClick={onCancel} disabled={isSubmitting}>
          Atšaukti
        </Button>
        <Button
          type="submit"
          disabled={isSubmitting}
        >
          {isSubmitting ? (
            <Loader2 className="mr-2 h-4 w-4 animate-spin" />
          ) : (
            isNewEmployee ? 'Pridėti darbuotoją' : 'Išsaugoti pakeitimus'
          )}
        </Button>
      </div>
    </form>
  );
});

export default EmployeeForm;