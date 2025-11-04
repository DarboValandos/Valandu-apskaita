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
  phone_number_val TEXT;
  start_date_val DATE := NULL;
BEGIN
  RAISE NOTICE 'handle_new_user triggered for user ID: %', new.id;
  RAISE NOTICE 'Raw user metadata: %', new.raw_user_meta_data;

  user_role := COALESCE(new.raw_user_meta_data ->> 'role', 'employee');
  RAISE NOTICE 'Derived user_role: %', user_role;

  first_name_val := NULLIF(TRIM(new.raw_user_meta_data ->> 'first_name'), '');
  last_name_val := NULLIF(TRIM(new.raw_user_meta_data ->> 'last_name'), '');
  company_name_val := NULLIF(TRIM(new.raw_user_meta_data ->> 'company_name'), '');
  user_job_title_val := NULLIF(TRIM(new.raw_user_meta_data ->> 'job_title'), '');
  phone_number_val := COALESCE(NULLIF(TRIM(new.raw_user_meta_data ->> 'phone_number'), ''), 'Nenurodyta');

  IF new.raw_user_meta_data ->> 'start_date' IS NOT NULL AND TRIM(new.raw_user_meta_data ->> 'start_date') != '' THEN
    start_date_val := (new.raw_user_meta_data ->> 'start_date')::DATE;
    RAISE NOTICE 'Derived start_date_val: %', start_date_val;
  END IF;

  RAISE NOTICE 'Processed first_name_val: %', first_name_val;
  RAISE NOTICE 'Processed last_name_val: %', last_name_val;
  RAISE NOTICE 'Processed company_name_val: %', company_name_val;
  RAISE NOTICE 'Processed user_job_title_val: %', user_job_title_val;
  RAISE NOTICE 'Processed phone_number_val: %', phone_number_val;

  IF user_role = 'manager' AND company_name_val IS NOT NULL THEN
    RAISE NOTICE 'Attempting to insert new company: % by user: %', company_name_val, new.id;
    INSERT INTO public.companies (name, added_by_user_id)
    VALUES (company_name_val, new.id)
    RETURNING id INTO new_company_id;
    user_company_id := new_company_id;
    RAISE NOTICE 'New company ID created: %', new_company_id;

    -- NEW: Insert a 30-day subscription for the new company
    RAISE NOTICE 'Inserting 30-day subscription for new company ID: %', new_company_id;
    INSERT INTO public.company_subscriptions (company_id, plan_name, activated_until)
    VALUES (new_company_id, 'Trial', (NOW() + INTERVAL '30 days')::DATE);
    RAISE NOTICE 'Subscription inserted successfully for company ID: %', new_company_id;

  ELSE
    RAISE NOTICE 'Not creating a new company. User role: %, company_name_val is NULL: %', user_role, (company_name_val IS NULL);
    IF new.raw_user_meta_data ->> 'company_id' IS NOT NULL AND TRIM(new.raw_user_meta_data ->> 'company_id') != '' THEN
      user_company_id := (new.raw_user_meta_data ->> 'company_id')::UUID;
      RAISE NOTICE 'Employee company_id from metadata: %', user_company_id;
    END IF;
  END IF;

  RAISE NOTICE 'Attempting to insert new profile for user ID: % with company_id: %', new.id, user_company_id;
  INSERT INTO public.profiles (id, first_name, last_name, role, company_id, email, job_title, start_date, phone_number)
  VALUES (
    new.id,
    first_name_val,
    last_name_val,
    user_role,
    user_company_id,
    new.email,
    user_job_title_val,
    start_date_val,
    phone_number_val
  );
  RAISE NOTICE 'Profile inserted successfully for user ID: %', new.id;
  RETURN new;
END;
$$;