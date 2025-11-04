CREATE OR REPLACE FUNCTION public.get_my_company_id()
 RETURNS uuid
 LANGUAGE sql
 SECURITY DEFINER
 SET search_path = ''
 STABLE
AS $function$
  SELECT company_id FROM public.profiles WHERE id = auth.uid();
$function$;