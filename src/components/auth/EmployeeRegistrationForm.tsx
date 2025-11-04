import React from 'react';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import * as z from 'zod';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { useSupabase } from '@/components/SessionContextProvider';
import { showError, showSuccess } from '@/utils/toast';
import { Loader2, UserPlus, CalendarIcon } from 'lucide-react';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Company } from '@/types/supabase'; // Importuojame Company tipą
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import { Calendar } from '@/components/ui/calendar';
import { cn } from '@/lib/utils';
import { format } from 'date-fns';
import { lt } from 'date-fns/locale';

const employeeRegistrationSchema = z.object({
  first_name: z.string().min(1, "Vardas yra privalomas."),
  last_name: z.string().min(1, "Pavardė yra privaloma."),
  company_id: z.string().min(1, "Įmonės pasirinkimas yra privalomas."),
  email: z.string().email("Neteisingas el. pašto formatas."),
  phone_number: z.string().min(1, "Telefono numeris yra privalomas."), // Naujas laukas
  start_date: z.date().nullable().optional(), // Naujas laukas: įdarbinimo data
  password: z.string().min(6, "Slaptažodis turi būti bent 6 simbolių ilgio."),
  confirmPassword: z.string(),
}).refine((data) => data.password === data.confirmPassword, {
  message: "Slaptažodžiai nesutampa.",
  path: ["confirmPassword"],
});

type EmployeeRegistrationFormValues = z.infer<typeof employeeRegistrationSchema>;

interface EmployeeRegistrationFormProps {
  onRegistrationSuccess: () => void;
  companies: Company[]; // Nauja savybė
  loadingCompanies: boolean; // Nauja savybė
}

const EmployeeRegistrationForm: React.FC<EmployeeRegistrationFormProps> = ({ onRegistrationSuccess, companies, loadingCompanies }) => {
  const { supabase } = useSupabase();

  const {
    register,
    handleSubmit,
    formState: { errors, isSubmitting },
    reset,
    setValue,
    watch,
  } = useForm<EmployeeRegistrationFormValues>({
    resolver: zodResolver(employeeRegistrationSchema),
    defaultValues: {
      first_name: '',
      last_name: '',
      company_id: '',
      email: '',
      phone_number: '', // Default to empty string
      start_date: null,
      password: '',
      confirmPassword: '',
    },
  });

  const watchedStartDate = watch('start_date');

  const onSubmit = async (values: EmployeeRegistrationFormValues) => {
    const redirectToUrl = window.location.origin + '/login'; // Dinaminis nukreipimo URL

    const { error } = await supabase.auth.signUp({
      email: values.email,
      password: values.password,
      options: {
        data: {
          first_name: values.first_name,
          last_name: values.last_name,
          role: 'employee',
          company_id: values.company_id,
          phone_number: values.phone_number, // Pridėtas telefono numeris
          start_date: values.start_date ? format(values.start_date, 'yyyy-MM-dd') : null,
        },
        emailRedirectTo: redirectToUrl, // Add the redirect URL here
      },
    });

    if (error) {
      console.error('Darbuotojo registracijos klaida:', error);
      showError(error);
    } else {
      showSuccess('Darbuotojas sėkmingai užregistruotas! Patikrinkite savo el. paštą, kad patvirtintumėte paskyrą.');
      reset();
      onRegistrationSuccess();
    }
  };

  return (
    <form onSubmit={handleSubmit(onSubmit)} className="space-y-4">
      <div>
        <Label htmlFor="employee-first-name">Vardas</Label>
        <Input
          id="employee-first-name"
          placeholder="Įveskite savo vardą"
          {...register('first_name')}
          className="mt-1"
        />
        {errors.first_name && <p className="text-red-500 text-sm mt-1">{errors.first_name.message}</p>}
      </div>
      <div>
        <Label htmlFor="employee-last-name">Pavardė</Label>
        <Input
          id="employee-last-name"
          placeholder="Įveskite savo pavardę"
          {...register('last_name')}
          className="mt-1"
        />
        {errors.last_name && <p className="text-red-500 text-sm mt-1">{errors.last_name.message}</p>}
      </div>
      <div>
        <Label htmlFor="employee-company">Įmonė</Label>
        <Select onValueChange={(value) => setValue('company_id', value)} disabled={loadingCompanies || isSubmitting}>
          <SelectTrigger id="employee-company" className="w-full mt-1">
            <SelectValue placeholder={loadingCompanies ? "Kraunamos įmonės..." : "Pasirinkite įmonę"} />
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
      <div>
        <Label htmlFor="employee-email">El. paštas</Label>
        <Input
          id="employee-email"
          type="email"
          placeholder="vardas@imone.lt"
          {...register('email')}
          className="mt-1"
        />
        {errors.email && <p className="text-red-500 text-sm mt-1">{errors.email.message}</p>}
      </div>
      <div>
        <Label htmlFor="employee-phone-number">Telefono numeris</Label>
        <Input
          id="employee-phone-number"
          type="tel"
          placeholder="+3706XXXXXXX"
          {...register('phone_number')}
          className="mt-1"
        />
        {errors.phone_number && <p className="text-red-500 text-sm mt-1">{errors.phone_number.message}</p>}
      </div>
      <div>
        <Label htmlFor="employee-start-date">Įdarbinimo data (neprivaloma)</Label>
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
      <div>
        <Label htmlFor="employee-password">Slaptažodis</Label>
        <Input
          id="employee-password"
          type="password"
          {...register('password')}
          className="mt-1"
        />
        {errors.password && <p className="text-red-500 text-sm mt-1">{errors.password.message}</p>}
      </div>
      <div>
        <Label htmlFor="employee-confirm-password">Patvirtinti slaptažodį</Label>
        <Input
          id="employee-confirm-password"
          type="password"
          {...register('confirmPassword')}
          className="mt-1"
        />
        {errors.confirmPassword && <p className="text-red-500 text-sm mt-1">{errors.confirmPassword.message}</p>}
      </div>
      <Button type="submit" className="w-full" disabled={isSubmitting}>
        {isSubmitting ? (
          <Loader2 className="mr-2 h-4 w-4 animate-spin" />
        ) : (
          <UserPlus className="mr-2 h-4 w-4" />
        )}
        Registruotis
      </Button>
    </form>
  );
};

export default EmployeeRegistrationForm;