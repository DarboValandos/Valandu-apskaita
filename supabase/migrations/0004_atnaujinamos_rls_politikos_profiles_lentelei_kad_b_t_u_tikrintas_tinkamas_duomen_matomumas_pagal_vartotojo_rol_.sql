-- Pašalinama esama 'profiles_select_policy', kad būtų išvengta konfliktų
DROP POLICY IF EXISTS "Allow authenticated users to read their own profile" ON public.profiles;

-- Sukuriama nauja, išsamesnė SELECT politika 'profiles' lentelei
CREATE POLICY "Enable read access for users based on role and company" ON public.profiles
FOR SELECT TO authenticated
USING (
  (auth.uid() = id) OR -- Darbuotojai gali matyti savo profilį
  (EXISTS (SELECT 1 FROM public.profiles WHERE (public.profiles.id = auth.uid() AND public.profiles.role = 'admin'::text))) OR -- Administratoriai gali matyti visus profilius
  (EXISTS (SELECT 1 FROM public.profiles WHERE (public.profiles.id = auth.uid() AND public.profiles.role = 'manager'::text AND public.profiles.company_id = profiles.company_id))) -- Vadovai gali matyti profilius savo įmonėje
);