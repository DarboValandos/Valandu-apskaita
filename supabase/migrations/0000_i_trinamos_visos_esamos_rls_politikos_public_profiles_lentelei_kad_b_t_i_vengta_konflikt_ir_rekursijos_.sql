DROP POLICY IF EXISTS "Users can view their own profile, or all if admin, or company if manager" ON public.profiles;
DROP POLICY IF EXISTS "Users can insert their own profile, or all if admin, or company if manager" ON public.profiles;
DROP POLICY IF EXISTS "Users can update their own profile, or all if admin, or company if manager" ON public.profiles;
DROP POLICY IF EXISTS "Admins can delete any profile, managers can delete company profiles" ON public.profiles;