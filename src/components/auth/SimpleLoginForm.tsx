import React from 'react';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import * as z from 'zod';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { useSupabase } from '@/components/SessionContextProvider';
import { showError, showSuccess } from '@/utils/toast';
import { Loader2, LogIn } from 'lucide-react';

const loginSchema = z.object({
  email: z.string().email("Neteisingas el. pašto formatas."),
  password: z.string().min(6, "Slaptažodis turi būti bent 6 simbolių ilgio."),
});

type LoginFormValues = z.infer<typeof loginSchema>;

const SimpleLoginForm: React.FC = () => {
  const { supabase } = useSupabase();
  const {
    register,
    handleSubmit,
    formState: { errors, isSubmitting },
    reset,
  } = useForm<LoginFormValues>({
    resolver: zodResolver(loginSchema),
    defaultValues: {
      email: '',
      password: '',
    },
  });

  const onSubmit = async (values: LoginFormValues) => {
    const { error } = await supabase.auth.signInWithPassword({
      email: values.email,
      password: values.password,
    });

    if (error) {
      console.error('Prisijungimo klaida:', error);
      showError(error);
    } else {
      showSuccess('Sėkmingai prisijungėte!');
      reset();
    }
  };

  return (
    <form onSubmit={handleSubmit(onSubmit)} className="space-y-4">
      <div>
        <Label htmlFor="login-email">El. paštas</Label>
        <Input
          id="login-email"
          type="email"
          placeholder="vardas@imone.lt"
          {...register('email')}
          className="mt-1"
        />
        {errors.email && <p className="text-red-500 text-sm mt-1">{errors.email.message}</p>}
      </div>
      <div>
        <Label htmlFor="login-password">Slaptažodis</Label>
        <Input
          id="login-password"
          type="password"
          {...register('password')}
          className="mt-1"
        />
        {errors.password && <p className="text-red-500 text-sm mt-1">{errors.password.message}</p>}
      </div>
      <Button type="submit" className="w-full" disabled={isSubmitting}>
        {isSubmitting ? (
          <Loader2 className="mr-2 h-4 w-4 animate-spin" />
        ) : (
          <LogIn className="mr-2 h-4 w-4" />
        )}
        Prisijungti
      </Button>
    </form>
  );
};

export default SimpleLoginForm;