-- Pašalinama esama 'Enable read access for users based on role and company' politika, kad būtų išvengta konfliktų
DROP POLICY IF EXISTS "Enable read access for users based on role and company" ON public.profiles;

-- Sukuriama nauja SELECT politika 'profiles' lentelei, naudojant get_my_role() ir get_my_company_id() funkcijas
CREATE POLICY "profiles_select_policy_v2" ON public.profiles
FOR SELECT TO authenticated
USING (
  (auth.uid() = id) OR -- Darbuotojai gali matyti savo profilį
  (public.get_my_role() = 'admin'::text) OR -- Administratoriai gali matyti visus profilius
  (public.get_my_role() = 'manager'::text AND public.get_my_company_id() = company_id) -- Vadovai gali matyti profilius savo įmonėje
);