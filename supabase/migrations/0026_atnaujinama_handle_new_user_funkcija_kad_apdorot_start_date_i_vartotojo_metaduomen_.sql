CREATE OR REPLACE FUNCTION public.handle_new_user()
RETURNS TRIGGER
LANGUAGE PLPGSQL
SECURITY DEFINER SET search_path = ''
AS $$
DECLARE
  user_role TEXT;
  user_company_id UUID := NULL;
  company_name_val TEXT;
  new_company_id UUID;
  user_job_title_val TEXT;
  first_name_val TEXT;
  last_name_val TEXT;
  start_date_val DATE := NULL; -- Naujas kintamasis start_date
BEGIN
  RAISE NOTICE 'handle_new_user triggered for user ID: %', new.id;
  RAISE NOTICE 'Raw user metadata: %', new.raw_user_meta_data;

  user_role := COALESCE(new.raw_user_meta_data ->> 'role', 'employee');
  RAISE NOTICE 'Derived user_role: %', user_role;

  first_name_val := NULLIF(TRIM(new.raw_user_meta_data ->> 'first_name'), '');
  last_name_val := NULLIF(TRIM(new.raw_user_meta_data ->> 'last_name'), '');
  company_name_val := NULLIF(TRIM(new.raw_user_meta_data ->> 'company_name'), '');
  user_job_title_val := NULLIF(TRIM(new.raw_user_meta_data ->> 'job_title'), '');
  
  -- Nustatome start_date_val, jei jis yra metaduomenyse
  IF new.raw_user_meta_data ->> 'start_date' IS NOT NULL AND TRIM(new.raw_user_meta_data ->> 'start_date') != '' THEN
    start_date_val := (new.raw_user_meta_data ->> 'start_date')::DATE;
    RAISE NOTICE 'Derived start_date_val: %', start_date_val;
  END IF;

  RAISE NOTICE 'Processed first_name_val: %', first_name_val;
  RAISE NOTICE 'Processed last_name_val: %', last_name_val;
  RAISE NOTICE 'Processed company_name_val: %', company_name_val;
  RAISE NOTICE 'Processed user_job_title_val: %', user_job_title_val;

  -- Handle company creation for managers
  IF user_role = 'manager' AND company_name_val IS NOT NULL THEN
    RAISE NOTICE 'Attempting to insert new company: % by user: %', company_name_val, new.id;
    INSERT INTO public.companies (name, added_by_user_id)
    VALUES (company_name_val, new.id)
    RETURNING id INTO new_company_id;
    user_company_id := new_company_id;
    RAISE NOTICE 'New company ID created: %', new_company_id;
  ELSE
    RAISE NOTICE 'Not creating a new company. User role: %, company_name_val is NULL: %', user_role, (company_name_val IS NULL);
    -- For employees, try to get company_id from metadata, but only if it's not empty
    IF new.raw_user_meta_data ->> 'company_id' IS NOT NULL AND TRIM(new.raw_user_meta_data ->> 'company_id') != '' THEN
      user_company_id := (new.raw_user_meta_data ->> 'company_id')::UUID;
      RAISE NOTICE 'Employee company_id from metadata: %', user_company_id;
    END IF;
  END IF;

  RAISE NOTICE 'Attempting to insert new profile for user ID: % with company_id: %', new.id, user_company_id;
  INSERT INTO public.profiles (id, first_name, last_name, role, company_id, email, job_title, start_date) -- Pridėtas start_date
  VALUES (
    new.id,
    first_name_val,
    last_name_val,
    user_role,
    user_company_id,
    new.email,
    user_job_title_val,
    start_date_val -- Pridėtas start_date
  );
  RAISE NOTICE 'Profile inserted successfully for user ID: %', new.id;
  RETURN new;
END;
$$;

-- Trigger the function on user creation
DROP TRIGGER IF EXISTS on_auth_user_created ON auth.users;
CREATE TRIGGER on_auth_user_created
  AFTER INSERT ON auth.users
  FOR EACH ROW EXECUTE FUNCTION public.handle_new_user();