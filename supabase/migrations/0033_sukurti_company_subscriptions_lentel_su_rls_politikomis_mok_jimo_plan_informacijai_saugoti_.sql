-- Sukurti company_subscriptions lentelę
CREATE TABLE public.company_subscriptions (
  id UUID DEFAULT gen_random_uuid() PRIMARY KEY,
  company_id UUID NOT NULL REFERENCES public.companies(id) ON DELETE CASCADE,
  plan_name TEXT NOT NULL,
  activated_until DATE NOT NULL,
  created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW()
);

-- Įjungti RLS (PRIVALOMA saugumui)
ALTER TABLE public.company_subscriptions ENABLE ROW LEVEL SECURITY;

-- RLS politika: Vadovai gali peržiūrėti savo įmonės prenumeratas
CREATE POLICY "Managers can view their company's subscriptions" ON public.company_subscriptions
FOR SELECT TO authenticated
USING (company_id = public.get_my_company_id());

-- RLS politika: Vadovai gali atnaujinti savo įmonės prenumeratas
CREATE POLICY "Managers can update their company's subscriptions" ON public.company_subscriptions
FOR UPDATE TO authenticated
USING (company_id = public.get_my_company_id());

-- RLS politika: Administratoriai gali peržiūrėti visas prenumeratas
CREATE POLICY "Admins can view all subscriptions" ON public.company_subscriptions
FOR SELECT TO authenticated
USING (public.get_my_role() = 'admin');

-- RLS politika: Administratoriai gali atnaujinti visas prenumeratas
CREATE POLICY "Admins can update all subscriptions" ON public.company_subscriptions
FOR UPDATE TO authenticated
USING (public.get_my_role() = 'admin');

-- RLS politika: Administratoriai gali įterpti prenumeratas
CREATE POLICY "Admins can insert subscriptions" ON public.company_subscriptions
FOR INSERT TO authenticated
WITH CHECK (public.get_my_role() = 'admin');

-- RLS politika: Administratoriai gali ištrinti prenumeratas
CREATE POLICY "Admins can delete subscriptions" ON public.company_subscriptions
FOR DELETE TO authenticated
USING (public.get_my_role() = 'admin');