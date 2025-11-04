-- Sukurti subscription_orders lentelę
CREATE TABLE public.subscription_orders (
  id UUID DEFAULT gen_random_uuid() PRIMARY KEY,
  company_id UUID REFERENCES public.companies(id) ON DELETE CASCADE NOT NULL,
  ordered_by_user_id UUID REFERENCES auth.users(id) ON DELETE SET NULL,
  order_date TIMESTAMP WITH TIME ZONE DEFAULT NOW() NOT NULL,
  plan_name TEXT NOT NULL,
  quantity_months INTEGER NOT NULL,
  status TEXT DEFAULT 'pending' NOT NULL, -- 'pending', 'approved', 'rejected'
  total_amount NUMERIC, -- Bus apskaičiuojama
  payer_company_name TEXT NOT NULL,
  payer_company_code TEXT NOT NULL,
  payer_address TEXT NOT NULL,
  payer_vat_code TEXT,
  payer_email TEXT NOT NULL,
  created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW()
);

-- Įjungti RLS (PRIVALOMA saugumui)
ALTER TABLE public.subscription_orders ENABLE ROW LEVEL SECURITY;

-- RLS politika: Administratoriai gali matyti visus užsakymus
CREATE POLICY "Admins can view all subscription orders" ON public.subscription_orders
FOR SELECT TO authenticated USING (get_my_role() = 'admin');

-- RLS politika: Administratoriai gali įterpti užsakymus (jei reikėtų rankiniu būdu)
CREATE POLICY "Admins can insert subscription orders" ON public.subscription_orders
FOR INSERT TO authenticated WITH CHECK (get_my_role() = 'admin');

-- RLS politika: Administratoriai gali atnaujinti užsakymus
CREATE POLICY "Admins can update subscription orders" ON public.subscription_orders
FOR UPDATE TO authenticated USING (get_my_role() = 'admin');

-- RLS politika: Administratoriai gali ištrinti užsakymus
CREATE POLICY "Admins can delete subscription orders" ON public.subscription_orders
FOR DELETE TO authenticated USING (get_my_role() = 'admin');

-- RLS politika: Vadovai gali įterpti savo įmonės užsakymus
CREATE POLICY "Managers can insert their own company's subscription orders" ON public.subscription_orders
FOR INSERT TO authenticated WITH CHECK (auth.uid() = ordered_by_user_id AND company_id = get_my_company_id());

-- RLS politika: Vadovai gali matyti savo įmonės užsakymus
CREATE POLICY "Managers can view their own company's subscription orders" ON public.subscription_orders
FOR SELECT TO authenticated USING (company_id = get_my_company_id());