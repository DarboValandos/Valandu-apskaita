CREATE OR REPLACE FUNCTION public.get_my_role()
 RETURNS text
 LANGUAGE sql
 SECURITY DEFINER
 SET search_path = ''
 STABLE
AS $function$
  SELECT role FROM public.profiles WHERE id = auth.uid();
$function$;