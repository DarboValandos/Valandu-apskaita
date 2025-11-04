-- Pašalinama sena, ribojanti UPDATE politika
DROP POLICY IF EXISTS "Allow authenticated users to update their own profile" ON public.profiles;

-- Sukuriama nauja UPDATE politika, leidžianti vartotojams atnaujinti savo profilį,
-- administratoriams atnaujinti bet kurį profilį,
-- ir vadovams atnaujinti darbuotojų profilius savo įmonėje.
CREATE POLICY "profiles_update_policy_v2" ON public.profiles
FOR UPDATE TO authenticated
USING (
  (auth.uid() = id) OR
  (get_my_role() = 'admin'::text) OR
  ((get_my_role() = 'manager'::text) AND (get_my_company_id() = company_id))
);