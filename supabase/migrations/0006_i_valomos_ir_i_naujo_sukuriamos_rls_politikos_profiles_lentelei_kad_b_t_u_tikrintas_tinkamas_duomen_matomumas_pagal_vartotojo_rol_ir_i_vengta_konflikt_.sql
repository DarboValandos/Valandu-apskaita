-- Drop all existing SELECT policies on public.profiles to ensure a clean slate
DROP POLICY IF EXISTS "profiles_select_policy_v2" ON public.profiles;
DROP POLICY IF EXISTS "Enable read access for users based on role and company" ON public.profiles;
DROP POLICY IF EXISTS "Allow authenticated users to read their own profile" ON public.profiles;
DROP POLICY IF EXISTS "profiles_select_policy" ON public.profiles;
DROP POLICY IF EXISTS "profiles_public_read_policy" ON public.profiles;

-- Re-create the correct SELECT policy for public.profiles
CREATE POLICY "profiles_select_policy_v2" ON public.profiles
FOR SELECT TO authenticated
USING (
  (auth.uid() = id) OR -- Darbuotojai gali matyti savo profilį
  (public.get_my_role() = 'admin'::text) OR -- Administratoriai gali matyti visus profilius
  (public.get_my_role() = 'manager'::text AND public.get_my_company_id() = company_id) -- Vadovai gali matyti profilius savo įmonėje
);