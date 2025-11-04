-- Ištrinama esama plati INSERT politika 'companies' lentelei
DROP POLICY IF EXISTS "Admin can insert companies" ON public.companies;

-- Sukuriama nauja politika, leidžianti prisijungusiems vadovams įterpti įmones,
-- užtikrinant, kad 'added_by_user_id' yra nustatytas į jų pačių vartotojo ID.
CREATE POLICY "Managers can insert their own companies" ON public.companies
FOR INSERT TO authenticated
WITH CHECK (auth.uid() = added_by_user_id AND get_my_role() = 'manager');

-- Sukuriama politika, leidžianti administratoriams įterpti įmones.
CREATE POLICY "Admins can insert companies" ON public.companies
FOR INSERT TO authenticated
WITH CHECK (get_my_role() = 'admin');