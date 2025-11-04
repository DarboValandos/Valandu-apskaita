import React from 'react';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import * as z from 'zod';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { useSupabase } from '@/components/SessionContextProvider';
import { showError, showSuccess } from '@/utils/toast';
import { Loader2, UserPlus } from 'lucide-react';

const companyRegistrationSchema = z.object({
  company_name: z.string().min(1, "Įmonės pavadinimas yra privalomas."),
  first_name: z.string().min(1, "Vardas yra privalomas."),
    last_name: z.string().min(1, "Pavardė yra privaloma."),
  email: z.string().email("Neteisingas el. pašto formatas."),
  phone_number: z.string().min(1, "Telefono numeris yra privalomas."), // Naujas laukas
  password: z.string().min(6, "Slaptažodis turi būti bent 6 simbolių ilgio."),
  confirmPassword: z.string(),
}).refine((data) => data.password === data.confirmPassword, {
  message: "Slaptažodžiai nesutampa.",
  path: ["confirmPassword"],
});

type CompanyRegistrationFormValues = z.infer<typeof companyRegistrationSchema>;

interface CompanyRegistrationFormProps {
  onRegistrationSuccess: () => void;
}

const CompanyRegistrationForm: React.FC<CompanyRegistrationFormProps> = ({ onRegistrationSuccess }) => {
  const { supabase } = useSupabase();
  const {
    register,
    handleSubmit,
    formState: { errors, isSubmitting },
    reset,
  } = useForm<CompanyRegistrationFormValues>({
    resolver: zodResolver(companyRegistrationSchema),
    defaultValues: {
      company_name: '',
      first_name: '',
      last_name: '',
      email: '',
      phone_number: '', // Default to empty string
      password: '',
      confirmPassword: '',
    },
  });

  const onSubmit = async (values: CompanyRegistrationFormValues) => {
    // Papildomas patikrinimas, kad įmonės pavadinimas nebūtų tuščias
    if (!values.company_name || values.company_name.trim() === '') {
      showError('Įmonės pavadinimas negali būti tuščias. Prašome jį įvesti.');
      return;
    }

    // Patikrinti, ar įmonė su tokiu pavadinimu jau egzistuoja
    const { data: existingCompany, error: companyCheckError } = await supabase
      .from('companies')
      .select('id')
      .ilike('name', values.company_name) // Naudojame ilike, kad būtų case-insensitive
      .single();

    if (companyCheckError && companyCheckError.code !== 'PGRST116') { // PGRST116 reiškia "No rows found"
      console.error('Klaida tikrinant įmonės pavadinimą:', companyCheckError);
      showError('Įvyko klaida tikrinant įmonės pavadinimą. Bandykite dar kartą.');
      return;
    }

    if (existingCompany) {
      showError('Tokia įmonė jau užregistruota. Prašome pasirinkti kitą pavadinimą arba prisijungti.');
      return;
    }

    const redirectToUrl = window.location.origin + '/login'; // Dinaminis nukreipimo URL

    const { error } = await supabase.auth.signUp({
      email: values.email,
      password: values.password,
      options: {
        data: {
          first_name: values.first_name,
          last_name: values.last_name,
          role: 'manager',
          company_name: values.company_name, // Bus naudojama handle_new_user funkcijoje
          phone_number: values.phone_number, // Pridėtas telefono numeris
        },
        emailRedirectTo: redirectToUrl, // Add the redirect URL here
      },
    });

    if (error) {
      console.error('Įmonės registracijos klaida:', error);
      showError(error);
    } else {
      showSuccess('Įmonė sėkmingai užregistruota! Patikrinkite savo el. paštą, kad patvirtintumėte paskyrą.');
      reset();
      onRegistrationSuccess(); // Iškviesti funkciją, kad perjungtų skirtuką ir atnaujintų įmonių sąrašą
    }
  };

  return (
    <form onSubmit={handleSubmit(onSubmit)} className="space-y-4">
      <div>
        <Label htmlFor="company-name">Įmonė</Label>
        <Input
          id="company-name"
          placeholder="Įveskite įmonės pavadinimą"
          {...register('company_name')}
          className="mt-1"
        />
        {errors.company_name && <p className="text-red-500 text-sm mt-1">{errors.company_name.message}</p>}
      </div>
      <div>
        <Label htmlFor="manager-first-name">Vardas</Label>
        <Input
          id="manager-first-name"
          placeholder="Įveskite savo vardą"
          {...register('first_name')}
          className="mt-1"
        />
        {errors.first_name && <p className="text-red-500 text-sm mt-1">{errors.first_name.message}</p>}
      </div>
      <div>
        <Label htmlFor="manager-last-name">Pavardė</Label>
        <Input
          id="manager-last-name"
          placeholder="Įveskite savo pavardę"
          {...register('last_name')}
          className="mt-1"
        />
        {errors.last_name && <p className="text-red-500 text-sm mt-1">{errors.last_name.message}</p>}
      </div>
      <div>
        <Label htmlFor="manager-email">El. paštas</Label>
        <Input
          id="manager-email"
          type="email"
          placeholder="vadovas@imone.lt"
          {...register('email')}
          className="mt-1"
        />
        {errors.email && <p className="text-red-500 text-sm mt-1">{errors.email.message}</p>}
      </div>
      <div>
        <Label htmlFor="manager-phone-number">Telefono numeris</Label>
        <Input
          id="manager-phone-number"
          type="tel"
          placeholder="+3706XXXXXXX"
          {...register('phone_number')}
          className="mt-1"
        />
        {errors.phone_number && <p className="text-red-500 text-sm mt-1">{errors.phone_number.message}</p>}
      </div>
      <div>
        <Label htmlFor="manager-password">Slaptažodis</Label>
        <Input
          id="manager-password"
          type="password"
          {...register('password')}
          className="mt-1"
        />
        {errors.password && <p className="text-red-500 text-sm mt-1">{errors.password.message}</p>}
      </div>
      <div>
        <Label htmlFor="manager-confirm-password">Patvirtinti slaptažodį</Label>
        <Input
          id="manager-confirm-password"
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
        Registruoti įmonę ir vadovą
      </Button>
    </form>
  );
};

export default CompanyRegistrationForm;