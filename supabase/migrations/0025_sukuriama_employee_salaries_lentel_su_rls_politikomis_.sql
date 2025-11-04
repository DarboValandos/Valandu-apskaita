CREATE TABLE public.employee_salaries (
  id UUID DEFAULT gen_random_uuid() PRIMARY KEY,
  user_id UUID REFERENCES public.profiles(id) ON DELETE CASCADE NOT NULL,
  hourly_rate NUMERIC(10, 2) NOT NULL,
  effective_date DATE NOT NULL,
  created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
  updated_at TIMESTAMP WITH TIME ZONE DEFAULT NOW()
);

ALTER TABLE public.employee_salaries ENABLE ROW LEVEL SECURITY;

-- Darbuotojai gali matyti tik savo atlyginimo istoriją
CREATE POLICY "Employees can view their own salary history" ON public.employee_salaries
FOR SELECT TO authenticated USING (auth.uid() = user_id);

-- Vadovai gali matyti/valdyti savo įmonės darbuotojų atlyginimus
CREATE POLICY "Managers can manage salaries for their company's employees" ON public.employee_salaries
FOR ALL TO authenticated
USING (
  EXISTS (
    SELECT 1 FROM public.profiles manager_profile
    WHERE manager_profile.id = auth.uid()
    AND manager_profile.role = 'manager'
    AND manager_profile.company_id = (SELECT p.company_id FROM public.profiles p WHERE p.id = employee_salaries.user_id)
  )
)
WITH CHECK (
  EXISTS (
    SELECT 1 FROM public.profiles manager_profile
    WHERE manager_profile.id = auth.uid()
    AND manager_profile.role = 'manager'
    AND manager_profile.company_id = (SELECT p.company_id FROM public.profiles p WHERE p.id = employee_salaries.user_id)
  )
);

-- Administratoriai gali valdyti visus atlyginimus
CREATE POLICY "Admins can manage all salaries" ON public.employee_salaries
FOR ALL TO authenticated USING (get_my_role() = 'admin');