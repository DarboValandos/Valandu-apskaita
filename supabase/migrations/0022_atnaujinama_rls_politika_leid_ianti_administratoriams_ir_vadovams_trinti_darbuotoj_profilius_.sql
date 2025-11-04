-- Pašalinama esama politika, leidžianti vartotojams trinti tik savo profilį
DROP POLICY IF EXISTS "Allow authenticated users to delete their own profile" ON public.profiles;

-- Sukuriama nauja politika, leidžianti:
-- 1. Vartotojui trinti savo profilį.
-- 2. Administratoriui trinti bet kurį profilį.
-- 3. Vadovui trinti darbuotojų profilius savo įmonėje.
CREATE POLICY "Managers and Admins can delete profiles" ON public.profiles
FOR DELETE TO authenticated
USING (
  (auth.uid() = id) OR -- Vartotojas gali trinti savo profilį
  (EXISTS (SELECT 1 FROM public.profiles WHERE id = auth.uid() AND role = 'admin')) OR -- Administratorius gali trinti bet kurį profilį
  (EXISTS (
    SELECT 1 FROM public.profiles AS manager_profile
    WHERE
      manager_profile.id = auth.uid() AND
      manager_profile.role = 'manager' AND
      manager_profile.company_id IS NOT NULL AND
      manager_profile.company_id = profiles.company_id AND
      profiles.role = 'employee' -- Vadovai gali trinti tik darbuotojų profilius
  ))
);