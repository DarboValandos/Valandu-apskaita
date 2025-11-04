import { useState } from 'react';
import { useSupabase } from '@/components/SessionContextProvider';
import { Loader2, Info, ShoppingCart, CheckCircle } from 'lucide-react';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { format, parseISO, differenceInDays, startOfDay, isPast } from 'date-fns';
import { lt } from 'date-fns/locale';
import { showError, showSuccess } from '@/utils/toast';
import { Button } from '@/components/ui/button';
import { cn } from '@/lib/utils';
import { Link, useNavigate } from 'react-router-dom'; // Importuojame Link ir useNavigate

interface Plan {
  name: string;
  display_name: string;
  price_per_month: number;
  description: string[];
  is_current?: boolean;
  is_trial?: boolean;
}

const InvoicesPayments = () => {
  const { effectiveProfile, effectiveCompanyId, loading: authLoading, supabase, companySubscription, subscriptionLoading } = useSupabase();
  const [isOrdering, setIsOrdering] = useState(false);
  const navigate = useNavigate(); // Naudojame useNavigate hook'ą

  const canAccessInvoicesPayments = !!effectiveProfile && (effectiveProfile.role === 'manager' || effectiveProfile.role === 'admin');

  const plans: Plan[] = [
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
      is_trial: true,
    },
    {
      name: 'Standard',
      display_name: 'Standartinis planas',
      price_per_month: 100, // As requested by user
      description: [
        'Vartotojų limitas: Neribotas',
        'Įrašų limitas: Neribotas',
        'Užduočių limitas: Neribotas',
        'Objektų kūrimas: Neribotas',
      ],
    },
  ];

  const currentSubscriptionEndDate = companySubscription?.activated_until ? parseISO(companySubscription.activated_until) : null;
  const daysRemaining = currentSubscriptionEndDate ? differenceInDays(currentSubscriptionEndDate, startOfDay(new Date())) : null;
  const isSubscriptionActive = currentSubscriptionEndDate ? !isPast(currentSubscriptionEndDate) : false;
  const currentPlanName = companySubscription?.plan_name || 'Nenurodyta';

  const handleChangePlan = async (planName: string) => {
    if (!effectiveCompanyId) {
      showError('Nepavyko rasti įmonės ID. Prašome prisijungti iš naujo.');
      return;
    }

    console.log(`handleChangePlan: Current Plan: ${currentPlanName}, Target Plan: ${planName}`);

    // Jei dabartinis planas yra "Trial" ir bandoma pakeisti į "Standard", nukreipiame į naujo užsakymo formą
    if (currentPlanName === 'Trial' && planName === 'Standard') {
      showSuccess('Būsite nukreipti į naujo užsakymo formą, kad galėtumėte atnaujinti planą.');
      navigate('/new-subscription-order');
      return; // Sustabdome tolesnį vykdymą
    }

    setIsOrdering(true);
    try {
      // Ši logika bus vykdoma tik tuo atveju, jei nebuvo nukreipimo į naujo užsakymo formą
      console.log(`Attempting to change plan for company ${effectiveCompanyId} to ${planName}`);
      showSuccess(`Plano keitimas į "${planName}" bus apdorotas netrukus!`);

      // Simuliuojame API iškvietimą prenumeratos atnaujinimui
      const { error } = await supabase
        .from('company_subscriptions')
        .update({ plan_name: planName, updated_at: new Date().toISOString() }) // Assuming updated_at exists
        .eq('company_id', effectiveCompanyId);

      if (error) {
        throw error;
      }

      // Čia galėtumėte atnaujinti prenumeratos duomenis kontekste, jei reikia
    } catch (error) {
      console.error('Error changing plan:', error);
      showError(`Nepavyko pakeisti plano: ${(error as Error).message}`);
    } finally {
      setIsOrdering(false);
    }
  };

  if (authLoading || subscriptionLoading) {
    return (
      <div className="flex items-center justify-center min-h-[calc(100vh-64px)]">
        <Loader2 className="h-8 w-8 animate-spin text-blue-600 mr-2" />
        <p className="text-lg text-gray-600">Kraunama prenumeratos informacija...</p>
      </div>
    );
  }

  if (!canAccessInvoicesPayments) {
    return (
      <div className="p-6 bg-white rounded-lg shadow-md">
        <h2 className="text-3xl font-bold text-gray-800 mb-6">Mokėjimo planai, sąskaitos</h2>
        <p className="text-red-500">Jūs neturite pakankamai teisių peržiūrėti šį puslapį.</p>
      </div>
    );
  }

  return (
    <div className="p-6 space-y-8 max-w-6xl mx-auto">
      <Card>
        <CardHeader>
          <CardTitle className="text-3xl font-bold text-gray-800">Mokėjimo planai, sąskaitos</CardTitle>
        </CardHeader>
        <CardContent className="space-y-6">
          <div className={cn(
            "flex items-center p-4 rounded-lg border",
            !isSubscriptionActive ? 'bg-red-500/10 text-red-800 border-red-600' : // Expired
            (daysRemaining !== null && daysRemaining <= 5 && daysRemaining > 0) ? 'bg-yellow-500/10 text-yellow-800 border-yellow-600' : // Warning
            'bg-green-500/10 text-green-800 border-green-600' // Active
          )}>
            <Info className={cn("h-5 w-5 mr-3",
              !isSubscriptionActive ? 'text-red-600' :
              (daysRemaining !== null && daysRemaining <= 5 && daysRemaining > 0) ? 'text-yellow-600' :
              'text-green-600'
            )} />
            <p className="font-medium">
              {currentSubscriptionEndDate ? (
                isSubscriptionActive ? (
                  `Dabartinis mokėjimo planas ${currentPlanName} aktyvuotas iki ${format(currentSubscriptionEndDate, 'yyyy-MM-dd', { locale: lt })}.`
                ) : (
                  `Jūsų prenumerata pasibaigė ${format(currentSubscriptionEndDate, 'yyyy-MM-dd', { locale: lt })}. Prašome susisiekti su administratoriumi dėl pratęsimo.`
                )
              ) : (
                'Nėra aktyvios prenumeratos. Prašome susisiekti su administratoriumi.'
              )}
            </p>
          </div>

          <Button asChild variant="outline" className="text-blue-600 border-blue-600 hover:bg-blue-50">
            <Link to="/new-subscription-order">
              NAUJAS UŽSAKYMAS..
            </Link>
          </Button>

          <h3 className="text-2xl font-bold text-gray-800 mt-8">Mokėjimo planai</h3>
          <p className="text-gray-600 mb-4">
            Galite pakeisti mokėjimo planą. Naujo plano galiojimo terminas bus atitinkamai pakoreguotas pagal likutinę dabartinio plano vertę.
          </p>

          <div className="grid grid-cols-1 gap-4">
            {plans.map((plan) => {
              const isCurrentPlan = currentPlanName === plan.name;
              const isExpired = !isSubscriptionActive && isCurrentPlan; // Only show expired if it's the current plan and it's not active

              return (
                <Card key={plan.name} className={cn(
                  "flex items-center justify-between p-4",
                  isCurrentPlan && "border-2 border-blue-500 shadow-md"
                )}>
                  <CardContent className="flex items-center p-0">
                    <ShoppingCart className="h-6 w-6 mr-4 text-gray-600" />
                    <div>
                      <CardTitle className="text-lg font-semibold">{plan.display_name}</CardTitle>
                      <ul className="list-none p-0 m-0 text-sm text-gray-600">
                        {plan.description.map((item, index) => (
                          <li key={index}>{item}</li>
                        ))}
                      </ul>
                    </div>
                  </CardContent>
                  <div className="text-right">
                    <p className="text-lg font-bold">
                      {plan.price_per_month === 0 ? 'Nemokamai' : `${plan.price_per_month.toFixed(2)} Eur / mėn.`}
                    </p>
                    {isCurrentPlan ? (
                      <span className="inline-flex items-center px-3 py-1 rounded-full text-sm font-medium bg-blue-100 text-blue-800">
                        <CheckCircle className="h-4 w-4 mr-1" /> Dabartinis planas
                      </span>
                    ) : (plan.is_trial ? null :
                      <Button
                        variant="outline"
                        onClick={() => handleChangePlan(plan.name)}
                        disabled={isOrdering || isExpired}
                        className={cn(
                          "mt-2",
                          isExpired && "opacity-50 cursor-not-allowed"
                        )}
                      >
                        {isOrdering ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : 'PAKEISTI PLANĄ'}
                      </Button>
                    )}
                    {isExpired && <p className="text-red-500 text-xs mt-1">Prenumerata pasibaigusi</p>}
                  </div>
                </Card>
              );
            })}
          </div>
        </CardContent>
      </Card>
    </div>
  );
};

export default InvoicesPayments;