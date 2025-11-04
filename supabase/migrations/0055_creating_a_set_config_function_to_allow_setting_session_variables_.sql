CREATE OR REPLACE FUNCTION public.set_config(key TEXT, value TEXT)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
AS $function$
BEGIN
  EXECUTE format('SET SESSION %I = %L', key, value);
END;
$function$;