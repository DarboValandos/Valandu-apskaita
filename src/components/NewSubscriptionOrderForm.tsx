import React, { useEffect, useState } from 'react';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import * as z from 'zod';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { RadioGroup, RadioGroupItem } from '@/components/ui/radio-group';
import { Textarea } from '@/components/ui/textarea';
import { Loader2, CheckCircle } from 'lucide-react';
import { showError, showSuccess } from '@/utils/toast';
import { useSupabase } from '@/components/SessionContextProvider';
import { useNavigate } from 'react-router-dom';
import { cn } from '@/lib/utils';

const orderSchema = z.object({
  company_name: z.string().min(1, "Įmonės pavadinimas yra privalomas."),
  company_code: z.string().min(1, "Įmonės kodas yra privalomas."),
  address: z.string().min(1, "Adresas yra privalomas."),
  vat_code: z.string().nullable().optional(),
  email: z.string().email("Neteisingas el. pašto formatas.").min(1, "El. paštas yra privalomas."),
  plan_name: z.enum(['Trial', 'Standard'], {
    errorMap: () => ({ message: "Privaloma pasirinkti mokėjimo planą." }),
  }),
  quantity: z.number().min(1, "Kiekis turi būti bent 1.").default(1),
});

type OrderFormValues = z.infer<typeof orderSchema>;

interface PlanDisplay {
  name: 'Trial' | 'Standard';
  display_name: string;
  price_per_month: number;
  description: string[];
}

const plans: PlanDisplay[] = [
  {
    name: 'Trial',
    display_name: 'Bandomasis planas',
    price_per_month: 0,
    description: [
      'Galioja 30 dienų',
      'Vartotojų limitas: Neribotas',
      'Įrašų limitas: Neribotas',
      'Objektų kūrimas: Neribotas',
    ],
  },
  {
    name: 'Standard',
    display_name: 'Standartinis planas',
    price_per_month: 100,
    description: [
      'Vartotojų limitas: Neribotas',
      'Įrašų limitas: Neribotas',
      'Užduočių limitas: Neribotas',
      'Objektų kūrimas: Neribotas',
    ],
  },
];

const NewSubscriptionOrderForm: React.FC = () => {
  const { supabase, effectiveProfile, effectiveCompanyId, session } = useSupabase();
  const navigate = useNavigate();
  const [loadingCompanyDetails, setLoadingCompanyDetails] = useState(true);

  const {
    register,
    handleSubmit,
    formState: { errors, isSubmitting },
    reset,
    setValue,
    watch,
  } = useForm<OrderFormValues>({
    resolver: zodResolver(orderSchema),
    defaultValues: {
      company_name: '',
      company_code: '',
      address: '',
      vat_code: '',
      email: '',
      plan_name: 'Standard',
      quantity: 1,
    },
  });

  const watchedPlanName = watch('plan_name');
  const watchedQuantity = watch('quantity');

  useEffect(() => {
    const fetchCompanyDetails = async () => {
      if (!effectiveCompanyId) {
        showError('Nepavyko rasti įmonės ID. Prašome prisijungti iš naujo.');
        setLoadingCompanyDetails(false);
        return;
      }

      const { data, error } = await supabase
        .from('companies')
        .select('name, address, vat_code, company_code')
        .eq('id', effectiveCompanyId)
        .single();

      if (error) {
        console.error('Error fetching company details:', error);
        showError('Nepavyko įkelti įmonės rekvizitų.');
      } else {
        reset({
          company_name: data.name || '',
          company_code: data.company_code || '',
          address: data.address || '',
          vat_code: data.vat_code || '',
          email: effectiveProfile?.email || '',
          plan_name: 'Standard',
          quantity: 1,
        });
      }
      setLoadingCompanyDetails(false);
    };

    if (effectiveCompanyId) {
      fetchCompanyDetails();
    } else {
      setLoadingCompanyDetails(false);
    }
  }, [effectiveCompanyId, supabase, reset, effectiveProfile]);

  const onSubmit = async (values: OrderFormValues) => {
    if (!effectiveCompanyId || !session?.user?.id) {
      showError('Nepavyko rasti įmonės ID arba vartotojo ID. Prašome prisijungti iš naujo.');
      return;
    }

    try {
      // Update company details (payer details)
      const { error: updateCompanyError } = await supabase
        .from('companies')
        .update({
          name: values.company_name,
          address: values.address,
          vat_code: values.vat_code,
          company_code: values.company_code,
        })
        .eq('id', effectiveCompanyId);

      if (updateCompanyError) {
        throw updateCompanyError;
      }

      // Calculate total amount
      const selectedPlan = plans.find(p => p.name === values.plan_name);
      const totalAmount = selectedPlan ? (selectedPlan.price_per_month * values.quantity) : 0;

      // Create a new subscription order entry
      const { error: insertOrderError } = await supabase
        .from('subscription_orders')
        .insert({
          company_id: effectiveCompanyId,
          ordered_by_user_id: session.user.id,
          plan_name: values.plan_name,
          quantity_months: values.quantity,
          status: 'pending', // Initial status
          total_amount: totalAmount,
          payer_company_name: values.company_name,
          payer_company_code: values.company_code,
          payer_address: values.address,
          payer_vat_code: values.vat_code,
          payer_email: values.email,
        });

      if (insertOrderError) {
        throw insertOrderError;
      }

      showSuccess('Užsakymas sėkmingai pateiktas! Administratorius jį peržiūrės ir netrukus gausite išankstinę sąskaitą apmokėjimui.');
      navigate('/invoices-payments'); // Redirect back to invoices page
    } catch (error) {
      console.error('Užsakymo klaida:', error);
      showError(`Nepavyko pateikti užsakymo: ${(error as Error).message}`);
    }
  };

  if (loadingCompanyDetails) {
    return (
      <div className="flex items-center justify-center min-h-[calc(100vh-64px)]">
        <Loader2 className="h-8 w-8 animate-spin text-blue-600 mr-2" />
        <p className="text-lg text-gray-600">Kraunami įmonės rekvizitai...</p>
      </div>
    );
  }

  if (!effectiveProfile || (effectiveProfile.role !== 'manager' && effectiveProfile.role !== 'admin')) {
    return (
      <div className="p-6 bg-white rounded-lg shadow-md">
        <h2 className="text-3xl font-bold text-gray-800 mb-6">Naujas užsakymas</h2>
        <p className="text-red-500">Jūs neturite pakankamai teisių peržiūrėti šį puslapį.</p>
      </div>
    );
  }

  const selectedPlan = plans.find(p => p.name === watchedPlanName);
  const calculatedTotal = selectedPlan ? (selectedPlan.price_per_month * watchedQuantity) : 0;

  return (
    <form onSubmit={handleSubmit(onSubmit)} className="space-y-8 p-6 bg-white rounded-lg shadow-md">
      <h2 className="text-3xl font-bold text-gray-800">Naujas užsakymas</h2>
      <p className="text-gray-600">
        Prašome nurodyti mokėtojo rekvizitus ir pasirinkti mokėjimo planą. Bus sugeneruota nauja išankstinė sąskaita apmokėjimui. (Senoji bus ištrinta.) Naują sąskaitą galėsite persiųsti į buhalteriją apmokėjimui. Po apmokėjimo bus aktyvuotas pasirinktas planas ir suformuota PVM sąskaita faktūra.
      </p>

      <section className="space-y-4">
        <h3 className="text-xl font-semibold text-gray-800">Mokėtojo rekvizitai</h3>
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <div>
            <Label htmlFor="company_name">Pavadinimas *</Label>
            <Input
              id="company_name"
              placeholder="Įmonės pavadinimas"
              {...register('company_name')}
              className="mt-1"
              disabled={isSubmitting}
            />
            {errors.company_name && <p className="text-red-500 text-sm mt-1">{errors.company_name.message}</p>}
          </div>
          <div>
            <Label htmlFor="company_code">Įmonės kodas *</Label>
            <Input
              id="company_code"
              placeholder="Įmonės kodas"
              {...register('company_code')}
              className="mt-1"
              disabled={isSubmitting}
            />
            {errors.company_code && <p className="text-red-500 text-sm mt-1">{errors.company_code.message}</p>}
          </div>
          <div>
            <Label htmlFor="address">Adresas *</Label>
            <Textarea
              id="address"
              placeholder="Įmonės adresas"
              {...register('address')}
              className="mt-1"
              disabled={isSubmitting}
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
              disabled={isSubmitting}
            />
            {errors.vat_code && <p className="text-red-500 text-sm mt-1">{errors.vat_code.message}</p>}
          </div>
          <div>
            <Label htmlFor="email">El. paštas *</Label>
            <Input
              id="email"
              type="email"
              placeholder="el.paštas@imone.lt"
              {...register('email')}
              className="mt-1"
              disabled={isSubmitting}
            />
            {errors.email && <p className="text-red-500 text-sm mt-1">{errors.email.message}</p>}
          </div>
        </div>
      </section>

      <section className="space-y-4">
        <h3 className="text-xl font-semibold text-gray-800">Mokėjimo planai</h3>
        <RadioGroup
          onValueChange={(value: 'Trial' | 'Standard') => setValue('plan_name', value)}
          value={watchedPlanName}
          className="space-y-4"
          disabled={isSubmitting}
        >
          <div className="grid grid-cols-1 gap-4">
            {plans.map((plan) => (
              plan.name === 'Trial' ? (
                <div
                  key={plan.name}
                  className={cn(
                    "flex flex-col items-start space-y-2 p-4 border rounded-md bg-gray-50 cursor-not-allowed opacity-70",
                    watchedPlanName === plan.name ? "border-blue-500 ring-2 ring-blue-500" : "border-gray-200"
                  )}
                >
                  <div className="flex items-center justify-between w-full">
                    <div className="flex items-center">
                      {/* No RadioGroupItem here */}
                      <span className="font-semibold text-lg">{plan.display_name}</span>
                      <span className="ml-2 inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-medium bg-green-100 text-green-800">
                        <CheckCircle className="h-3 w-3 mr-1" /> Nemokamas
                      </span>
                    </div>
                    <span className="font-bold text-lg">
                      {plan.price_per_month === 0 ? 'Nemokamai' : `${plan.price_per_month.toFixed(2)} Eur / mėn.`}
                    </span>
                  </div>
                  <ul className="list-disc list-inside text-sm text-gray-600 ml-6">
                    {plan.description.map((item, index) => (
                      <li key={index}>{item}</li>
                    ))}
                  </ul>
                </div>
              ) : (
                <Label
                  key={plan.name}
                  htmlFor={`plan-${plan.name}`}
                  className={cn(
                    "flex flex-col items-start space-y-2 p-4 border rounded-md cursor-pointer",
                    watchedPlanName === plan.name ? "border-blue-500 ring-2 ring-blue-500" : "border-gray-200",
                    isSubmitting && "opacity-70 cursor-not-allowed"
                  )}
                >
                  <div className="flex items-center justify-between w-full">
                    <div className="flex items-center">
                      <RadioGroupItem value={plan.name} id={`plan-${plan.name}`} className="mr-2" />
                      <span className="font-semibold text-lg">{plan.display_name}</span>
                    </div>
                    <span className="font-bold text-lg">
                      {plan.price_per_month === 0 ? 'Nemokamai' : `${plan.price_per_month.toFixed(2)} Eur / mėn.`}
                    </span>
                  </div>
                  <ul className="list-disc list-inside text-sm text-gray-600 ml-6">
                    {plan.description.map((item, index) => (
                      <li key={index}>{item}</li>
                    ))}
                  </ul>
                </Label>
              )
            ))}
          </div>
        </RadioGroup>
        {errors.plan_name && <p className="text-red-500 text-sm mt-1">{errors.plan_name.message}</p>}
      </section>

      <section className="space-y-4">
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <div>
            <Label htmlFor="quantity">Kiekis (mėnesiais) *</Label>
            <Input
              id="quantity"
              type="number"
              min="1"
              {...register('quantity', { valueAsNumber: true })}
              className="mt-1"
              disabled={isSubmitting || watchedPlanName === 'Trial'}
            />
            {errors.quantity && <p className="text-red-500 text-sm mt-1">{errors.quantity.message}</p>}
            {watchedPlanName === 'Trial' && <p className="text-sm text-muted-foreground mt-1">Bandomasis planas galioja 1 mėnesį.</p>}
          </div>
        </div>
        <div className="flex justify-between items-center p-4 bg-gray-100 rounded-md">
          <span className="text-lg font-semibold text-gray-800">Bendra suma:</span>
          <span className="text-2xl font-bold text-blue-600">{calculatedTotal.toFixed(2)} €</span>
        </div>
      </section>

      <div className="flex justify-end space-x-4 mt-8">
        <Button type="button" variant="outline" onClick={() => navigate('/invoices-payments')} disabled={isSubmitting}>
          Atšaukti
        </Button>
        <Button type="submit" disabled={isSubmitting}>
          {isSubmitting ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : 'Pateikti užsakymą'}
        </Button>
      </div>
    </form>
  );
};

export default NewSubscriptionOrderForm;