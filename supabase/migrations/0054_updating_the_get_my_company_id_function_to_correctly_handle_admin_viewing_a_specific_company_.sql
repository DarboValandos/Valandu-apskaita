CREATE OR REPLACE FUNCTION public.get_my_company_id()
 RETURNS uuid
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
DECLARE
  user_role TEXT;
  admin_viewing_company_id UUID;
BEGIN
  -- Get the current user's role from the profiles table
  SELECT role INTO user_role FROM public.profiles WHERE id = auth.uid();

  -- Check if the admin is viewing a specific company
  -- This value would be set by the client in the session context
  BEGIN
    admin_viewing_company_id := current_setting('app.admin_viewing_company_id', true)::UUID;
  EXCEPTION
    WHEN OTHERS THEN
      admin_viewing_company_id := NULL;
  END;

  IF user_role = 'admin' AND admin_viewing_company_id IS NOT NULL THEN
    RETURN admin_viewing_company_id;
  ELSE
    -- For managers, employees, or admins not viewing a specific company, return their own company_id
    RETURN (SELECT company_id FROM public.profiles WHERE id = auth.uid());
  END IF;
END;
$function$;