-- Function to update employee leave days when company workweek settings change
CREATE OR REPLACE FUNCTION public.update_employee_leave_on_company_workweek_change()
RETURNS TRIGGER
LANGUAGE PLPGSQL
SECURITY DEFINER SET search_path = ''
AS $$
DECLARE
  old_annual_leave_norm INTEGER;
  new_annual_leave_norm INTEGER;
  old_daily_hours_norm NUMERIC;
  new_daily_hours_norm NUMERIC;
  profile_record RECORD;
  current_used_percentage NUMERIC;
  new_remaining_days INTEGER;
BEGIN
  -- Check if workweek_type or daily_hours_norm actually changed
  IF NEW.workweek_type IS DISTINCT FROM OLD.workweek_type OR NEW.daily_hours_norm IS DISTINCT FROM OLD.daily_hours_norm THEN
    RAISE NOTICE 'Company workweek settings changed for company ID: %', NEW.id;

    old_annual_leave_norm := OLD.annual_leave_days_norm;
    new_annual_leave_norm := NEW.annual_leave_days_norm;
    old_daily_hours_norm := OLD.daily_hours_norm;
    new_daily_hours_norm := NEW.daily_hours_norm;

    -- Update all employees in this company
    FOR profile_record IN
      SELECT id, annual_leave_days, remaining_leave_days, individual_weekly_hours_norm
      FROM public.profiles
      WHERE company_id = NEW.id
    LOOP
      -- Calculate current used percentage based on old annual leave days
      IF profile_record.annual_leave_days > 0 THEN
        current_used_percentage := (profile_record.annual_leave_days - profile_record.remaining_leave_days)::NUMERIC / profile_record.annual_leave_days;
      ELSE
        current_used_percentage := 0; -- No leave days, so 0% used
      END IF;

      -- Determine new annual leave days based on new workweek_type
      new_annual_leave_norm := CASE NEW.workweek_type
                                WHEN 6 THEN 24
                                ELSE 20
                              END;

      -- Calculate new remaining leave days based on new annual leave days and current used percentage
      new_remaining_days := (new_annual_leave_norm * (1 - current_used_percentage))::INTEGER;
      
      -- Ensure remaining days are not negative or exceed new annual norm
      new_remaining_days := GREATEST(0, LEAST(new_remaining_days, new_annual_leave_norm));

      RAISE NOTICE '  Updating profile %: old_annual=%s, old_remaining=%s, new_annual=%s, new_remaining=%s',
                   profile_record.id, profile_record.annual_leave_days, profile_record.remaining_leave_days,
                   new_annual_leave_norm, new_remaining_days;

      UPDATE public.profiles
      SET
        annual_leave_days = new_annual_leave_norm,
        remaining_leave_days = new_remaining_days
      WHERE id = profile_record.id;
    END LOOP;
  END IF;

  RETURN NEW;
END;
$$;

-- Drop existing trigger if it exists to avoid conflicts during re-creation
DROP TRIGGER IF EXISTS on_company_workweek_update ON public.companies;

-- Create the trigger
CREATE TRIGGER on_company_workweek_update
AFTER UPDATE OF workweek_type, daily_hours_norm ON public.companies
FOR EACH ROW EXECUTE FUNCTION public.update_employee_leave_on_company_workweek_change();