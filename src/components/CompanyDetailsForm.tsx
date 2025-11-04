import React, { useEffect, useState } from 'react';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import * as z from 'zod';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { Loader2, Save } from 'lucide-react';
import { showError, showSuccess } from '@/utils/toast';
import { useSupabase } from '@/components/SessionContextProvider';
// Removed unused 'Company' import

const companyDetailsSchema = z.object({
  name: z.string().min(1, "Įmonės pavadinimas yra privalomas."),
  address: z.string().nullable(),
  vat_code: z.string().nullable(),
  company_code: z.string().nullable(),
});

type CompanyDetailsFormValues = z.infer<typeof companyDetailsSchema>;

interface CompanyDetailsFormProps {
  companyId: string;
}

const CompanyDetailsForm: React.FC<CompanyDetailsFormProps> = ({ companyId }) => {
  const { supabase, profile } = useSupabase();
  const [loading, setLoading] = useState(true);
  // Removed unused companyData state variable

  const {
    register,
    handleSubmit,
    formState: { errors, isSubmitting },
    reset,
    // Removed setValue as it's not directly used
  } = useForm<CompanyDetailsFormValues>({
    resolver: zodResolver(companyDetailsSchema),
    defaultValues: {
      name: '',
      address: '',
      vat_code: '',
      company_code: '',
    },
  });

  const fetchCompanyDetails = async () => {
    setLoading(true);
    if (!companyId) {
      setLoading(false);
      return;
    }

    const { data, error } = await supabase
      .from('companies')
      .select('id, name, address, vat_code, company_code')
      .eq('id', companyId)
      .single();

    if (error) {
      console.error('Error fetching company details:', error);
      showError('Nepavyko įkelti įmonės rekvizitų.');
    } else {
      reset({
        name: data.name || '',
        address: data.address || '',
        vat_code: data.vat_code || '',
        company_code: data.company_code || '',
      });
    }
    setLoading(false);
  };

  useEffect(() => {
    fetchCompanyDetails();
  }, [companyId, supabase]);

  const onSubmit = async (values: CompanyDetailsFormValues) => {
    if (!companyId) {
      showError('Nepavyko rasti įmonės ID. Prašome prisijungti iš naujo.');
      return;
    }

    const { error } = await supabase
      .from('companies')
      .update({
        name: values.name,
        address: values.address,
        vat_code: values.vat_code,
        company_code: values.company_code,
      })
      .eq('id', companyId);

    if (error) {
      console.error('Error updating company details:', error);
      showError(error);
    } else {
      showSuccess('Įmonės rekvizitai sėkmingai atnaujinti!');
      fetchCompanyDetails(); // Refresh data after update
    }
  };

  // Leidžiame keisti įmonės pavadinimą administratoriams IR vadovams
  const canEditCompanyName = profile && (profile.role === 'admin' || (profile.role === 'manager' && profile.company_id === companyId));
  const canManageCompanyDetails = profile && (profile.role === 'admin' || (profile.role === 'manager' && profile.company_id === companyId));


  if (loading) {
    return (
      <div className="flex items-center justify-center min-h-[200px]">
        <Loader2 className="h-8 w-8 animate-spin text-blue-600 mr-2" />
        <p className="text-lg text-gray-600">Kraunami įmonės rekvizitai...</p>
      </div>
    );
  }

  if (!canManageCompanyDetails) {
    return (
      <div className="p-6 bg-white rounded-lg shadow-md">
        <h2 className="text-3xl font-bold text-gray-800 mb-6">Įmonės Rekvizitai</h2>
        <p className="text-red-500">Jūs neturite pakankamai teisių peržiūrėti šį puslapį.</p>
      </div>
    );
  }

  return (
    <form onSubmit={handleSubmit(onSubmit)} className="space-y-6">
      <div>
        <Label htmlFor="name">Įmonės pavadinimas</Label>
        <Input
          id="name"
          placeholder="Įmonės pavadinimas"
          {...register('name')}
          className="mt-1"
          disabled={isSubmitting || !canEditCompanyName}
        />
        {errors.name && <p className="text-red-500 text-sm mt-1">{errors.name.message}</p>}
        {!canEditCompanyName && <p className="text-sm text-muted-foreground mt-1">Jūs neturite teisių keisti įmonės pavadinimo.</p>}
      </div>
      <div>
        <Label htmlFor="address">Adresas</Label>
        <Textarea
          id="address"
          placeholder="Įmonės adresas"
          {...register('address')}
          className="mt-1"
          disabled={isSubmitting || (profile?.role === 'manager' && profile.company_id !== companyId)}
        />
        {errors.address && <p className="text-red-500 text-sm mt-1">{errors.address.message}</p>}
      </div>
      <div>
        <Label htmlFor="vat_code">PVM mokėtojo kodas</Label>
        <Input
          id="vat_code"
          placeholder="PVM mokėtojo kodas"
          {...register('vat_code')}
          className="mt-1"
          disabled={isSubmitting || (profile?.role === 'manager' && profile.company_id !== companyId)}
        />
        {errors.vat_code && <p className="text-red-500 text-sm mt-1">{errors.vat_code.message}</p>}
      </div>
      <div>
        <Label htmlFor="company_code">Įmonės kodas</Label>
        <Input
          id="company_code"
          placeholder="Įmonės kodas"
          {...register('company_code')}
          className="mt-1"
          disabled={isSubmitting || (profile?.role === 'manager' && profile.company_id !== companyId)}
        />
        {errors.company_code && <p className="text-red-500 text-sm mt-1">{errors.company_code.message}</p>}
      </div>

      <Button type="submit" className="w-full" disabled={isSubmitting || !canManageCompanyDetails}>
        {isSubmitting ? (
          <Loader2 className="mr-2 h-4 w-4 animate-spin" />
        ) : (
          <Save className="mr-2 h-4 w-4" />
        )}
        Išsaugoti rekvizitus
      </Button>
    </form>
  );
};

export default CompanyDetailsForm;