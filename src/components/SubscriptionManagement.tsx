import React, { useEffect, useState } from 'react';
import { useSupabase } from '@/components/SessionContextProvider';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Loader2, CalendarPlus, Info, Save, CalendarIcon } from 'lucide-react';
import { showError, showSuccess } from '@/utils/toast';
import { CompanySubscription } from '@/types/supabase';
import { format, addMonths, parseISO, isPast, differenceInDays, startOfDay } from 'date-fns';
import { lt } from 'date-fns/locale';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import { Calendar } from '@/components/ui/calendar';
import { cn } from '@/lib/utils';
import { Input } from '@/components/ui/input'; // Import Input for plan name
import { Label } from '@/components/ui/label';


interface SubscriptionManagementProps {
  companyId: string; // Now accepts companyId as a prop
}

const SubscriptionManagement: React.FC<SubscriptionManagementProps> = ({ companyId }) => {
  const { supabase, profile, loading: authLoading } = useSupabase();
  const [currentSubscription, setCurrentSubscription] = useState<CompanySubscription | null>(null);
  const [loadingSubscription, setLoadingSubscription] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);

  // New states for editable subscription details
  const [editablePlanName, setEditablePlanName] = useState<string>('Standard');
  const [editableActivatedUntil, setEditableActivatedUntil] = useState<Date | undefined>(undefined);
  const [companyName, setCompanyName] = useState<string | null>(null); // State to store company name

  const fetchCompanyDetails = async (id: string) => {
    const { data, error } = await supabase
      .from('companies')
      .select('name')
      .eq('id', id)
      .single();
    if (error) {
      console.error('Error fetching company name:', error);
      setCompanyName(null);
    } else {
      setCompanyName(data.name);
    }
  };

  const fetchSubscription = async (id: string) => {
    setLoadingSubscription(true);
    const { data, error } = await supabase
      .from('company_subscriptions')
      .select('*')
      .eq('company_id', id)
      .single();

    if (error && error.code !== 'PGRST116') { // PGRST116 means "No rows found"
      console.error('Error fetching company subscription:', error);
      showError('Nepavyko įkelti įmonės prenumeratos informacijos.');
      setCurrentSubscription(null);
      setEditablePlanName('Standard');
      setEditableActivatedUntil(undefined);
    } else {
      setCurrentSubscription(data || null);
      setEditablePlanName(data?.plan_name || 'Standard');
      setEditableActivatedUntil(data?.activated_until ? parseISO(data.activated_until) : undefined);
    }
    setLoadingSubscription(false);
  };

  useEffect(() => {
    if (companyId) {
      fetchCompanyDetails(companyId);
      fetchSubscription(companyId);
    } else {
      setCurrentSubscription(null);
      setEditablePlanName('Standard');
      setEditableActivatedUntil(undefined);
      setCompanyName(null);
    }
  }, [companyId, supabase]);

  const handleSaveSubscription = async () => {
    if (!companyId) {
      showError('Nepasirinkta įmonė.');
      return;
    }
    if (!editableActivatedUntil) {
      showError('Privaloma nurodyti prenumeratos galiojimo datą.');
      return;
    }

    setIsSubmitting(true);
    const formattedDate = format(editableActivatedUntil, 'yyyy-MM-dd');

    let error = null;
    if (currentSubscription) {
      const { error: updateError } = await supabase
        .from('company_subscriptions')
        .update({
          activated_until: formattedDate,
          plan_name: editablePlanName,
        })
        .eq('id', currentSubscription.id);
      error = updateError;
    } else {
      const { error: insertError } = await supabase
        .from('company_subscriptions')
        .insert({
          company_id: companyId,
          plan_name: editablePlanName,
          activated_until: formattedDate,
        });
      error = insertError;
    }

    if (error) {
      console.error('Error saving subscription:', error);
      showError(error);
    } else {
      showSuccess('Prenumerata sėkmingai išsaugota!');
      fetchSubscription(companyId); // Refresh subscription data
    }
    setIsSubmitting(false);
  };

  const handleExtendSubscriptionByMonth = async () => {
    if (!companyId) {
      showError('Nepasirinkta įmonė.');
      return;
    }

    setIsSubmitting(true);
    const today = new Date();
    let newActivatedUntil: Date;

    if (currentSubscription && !isPast(parseISO(currentSubscription.activated_until))) {
      newActivatedUntil = addMonths(parseISO(currentSubscription.activated_until), 1);
    } else {
      newActivatedUntil = addMonths(today, 1);
    }

    const formattedNewDate = format(newActivatedUntil, 'yyyy-MM-dd');

    let error = null;
    if (currentSubscription) {
      const { error: updateError } = await supabase
        .from('company_subscriptions')
        .update({
          activated_until: formattedNewDate,
          plan_name: editablePlanName,
        })
        .eq('id', currentSubscription.id);
      error = updateError;
    } else {
      const { error: insertError } = await supabase
        .from('company_subscriptions')
        .insert({
          company_id: companyId,
          plan_name: editablePlanName,
          activated_until: formattedNewDate,
        });
      error = insertError;
    }

    if (error) {
      console.error('Error extending subscription:', error);
      showError(error);
    } else {
      showSuccess('Prenumerata sėkmingai pratęsta 1 mėnesiui!');
      fetchSubscription(companyId); // Refresh subscription data
    }
    setIsSubmitting(false);
  };

  if (authLoading || loadingSubscription) {
    return (
      <div className="flex items-center justify-center min-h-[200px]">
        <Loader2 className="h-8 w-8 animate-spin text-blue-600 mr-2" />
        <p className="text-lg text-gray-600">Kraunama prenumeratos informacija...</p>
      </div>
    );
  }

  if (profile?.role !== 'admin') {
    return (
      <Card className="w-full max-w-2xl mx-auto">
        <CardHeader>
          <CardTitle className="text-2xl font-bold text-gray-800">Prenumeratos valdymas</CardTitle>
          <CardDescription>Valdykite įmonių prenumeratas.</CardDescription>
        </CardHeader>
        <CardContent>
          <p className="text-red-500">Jūs neturite pakankamai teisių peržiūrėti šį puslapį.</p>
        </CardContent>
      </Card>
    );
  }

  const subscriptionEndDate = currentSubscription?.activated_until ? parseISO(currentSubscription.activated_until) : null;
  const daysRemaining = subscriptionEndDate ? differenceInDays(subscriptionEndDate, startOfDay(new Date())) : null;
  const isSubscriptionActive = subscriptionEndDate ? !isPast(subscriptionEndDate) : false;

  return (
    <Card className="w-full max-w-2xl mx-auto">
      <CardHeader>
        <CardTitle className="text-2xl font-bold text-gray-800">
          {companyName ? `${companyName} prenumeratos valdymas` : 'Prenumeratos valdymas'}
        </CardTitle>
        <CardDescription>Valdykite įmonės prenumeratą ir pratęskite jos galiojimą.</CardDescription>
      </CardHeader>
      <CardContent className="space-y-6">
        {companyId ? (
          <div className="space-y-4 p-4 border rounded-md bg-gray-50">
            <h3 className="text-lg font-semibold">Dabartinė prenumeratos būsena</h3>
            {loadingSubscription ? (
              <div className="flex items-center justify-center">
                <Loader2 className="h-5 w-5 animate-spin text-blue-600 mr-2" />
                <p className="text-gray-600">Kraunama...</p>
              </div>
            ) : (
              <>
                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  <div>
                    <Label htmlFor="plan-name">Plano pavadinimas</Label>
                    <Input
                      id="plan-name"
                      value={editablePlanName}
                      onChange={(e) => setEditablePlanName(e.target.value)}
                      placeholder="Plano pavadinimas"
                      className="mt-1"
                      disabled={isSubmitting}
                    />
                  </div>
                  <div>
                    <Label htmlFor="activated-until">Galioja iki</Label>
                    <Popover>
                      <PopoverTrigger asChild>
                        <Button
                          variant={"outline"}
                          className={cn(
                            "w-full justify-start text-left font-normal mt-1",
                            !editableActivatedUntil && "text-muted-foreground"
                          )}
                          disabled={isSubmitting}
                        >
                          <CalendarIcon className="mr-2 h-4 w-4" />
                          {editableActivatedUntil ? format(editableActivatedUntil, "yyyy-MM-dd", { locale: lt }) : <span>Pasirinkite datą</span>}
                        </Button>
                      </PopoverTrigger>
                      <PopoverContent className="w-auto p-0">
                        <Calendar
                          mode="single"
                          selected={editableActivatedUntil}
                          onSelect={setEditableActivatedUntil}
                          initialFocus
                          locale={lt}
                        />
                      </PopoverContent>
                    </Popover>
                  </div>
                </div>
                {subscriptionEndDate && (
                  <p className={isSubscriptionActive ? 'text-green-600' : 'text-red-600'}>
                    **Būsena:** {isSubscriptionActive ? `Liko ${daysRemaining} dienos(-ų)` : 'Prenumerata pasibaigusi'}
                  </p>
                )}
                <div className="flex space-x-2 mt-4">
                  <Button onClick={handleSaveSubscription} disabled={isSubmitting}>
                    {isSubmitting ? (
                      <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                    ) : (
                      <Save className="mr-2 h-4 w-4" />
                    )}
                    Išsaugoti prenumeratą
                  </Button>
                  <Button onClick={handleExtendSubscriptionByMonth} disabled={isSubmitting} variant="outline">
                    {isSubmitting ? (
                      <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                    ) : (
                      <CalendarPlus className="mr-2 h-4 w-4" />
                    )}
                    Pratęsti 1 mėnesiui
                  </Button>
                </div>
              </>
            )}
          </div>
        ) : (
          <div className="flex items-center p-4 rounded-lg bg-blue-500/10 text-blue-800 border border-blue-600">
            <Info className="h-5 w-5 mr-3 text-blue-600" />
            <p className="font-medium">
              Pasirinkite įmonę iš sąrašo, kad galėtumėte valdyti jos prenumeratą.
            </p>
          </div>
        )}
      </CardContent>
    </Card>
  );
};

export default SubscriptionManagement;