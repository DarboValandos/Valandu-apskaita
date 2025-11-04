CREATE OR REPLACE FUNCTION public.handle_new_user()
RETURNS TRIGGER
LANGUAGE PLPGSQL
SECURITY DEFINER SET search_path = ''
AS $$
DECLARE
  user_role TEXT;
  user_company_id UUID := NULL; -- Initialize to NULL
  company_name TEXT;
  new_company_id UUID;
  user_job_title TEXT;
BEGIN
  user_role := COALESCE(new.raw_user_meta_data ->> 'role', 'employee');
  company_name := new.raw_user_meta_data ->> 'company_name';
  user_job_title := new.raw_user_meta_data ->> 'job_title';

  -- Handle company creation for managers
  IF user_role = 'manager' AND company_name IS NOT NULL THEN
    INSERT INTO public.companies (name, added_by_user_id)
    VALUES (company_name, new.id)
    RETURNING id INTO new_company_id;
    user_company_id := new_company_id;
  ELSE
    -- For employees, try to get company_id from metadata, but only if it's not empty
    IF new.raw_user_meta_data ->> 'company_id' IS NOT NULL AND new.raw_user_meta_data ->> 'company_id' != '' THEN
      user_company_id := (new.raw_user_meta_data ->> 'company_id')::UUID;
    END IF;
  END IF;

  INSERT INTO public.profiles (id, first_name, last_name, role, company_id, email, job_title)
  VALUES (
    new.id,
    new.raw_user_meta_data ->> 'first_name',
    new.raw_user_meta_data ->> 'last_name',
    user_role,
    user_company_id, -- This will be NULL if not set or invalid
    new.email,
    user_job_title
  );
  RETURN new;
END;
$$;