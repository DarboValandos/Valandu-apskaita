CREATE OR REPLACE FUNCTION public.update_employee_summary_data()
RETURNS TRIGGER
LANGUAGE PLPGSQL
SECURITY DEFINER
SET search_path TO ''
AS $function$
DECLARE
    v_employee_id UUID;
    v_month TEXT;
    v_company_id UUID;
    v_year INTEGER;
    v_month_num INTEGER;
    v_total_hours NUMERIC := 0;
    v_total_costs NUMERIC := 0;
    v_avg_daily_hours NUMERIC := 0;
    v_assigned_projects JSONB := '[]'::jsonb;
    v_rec RECORD;
    v_hourly_rate NUMERIC;
    v_start_of_month DATE;
    v_end_of_month DATE;
    v_working_days_in_month INTEGER;
BEGIN
    IF TG_OP = 'DELETE' THEN
        v_employee_id := OLD.user_id;
        v_month := TO_CHAR(OLD.date, 'YYYY-MM');
        v_year := EXTRACT(YEAR FROM OLD.date);
        v_month_num := EXTRACT(MONTH FROM OLD.date);
    ELSE -- INSERT or UPDATE
        v_employee_id := NEW.user_id;
        v_month := TO_CHAR(NEW.date, 'YYYY-MM');
        v_year := EXTRACT(YEAR FROM NEW.date);
        v_month_num := EXTRACT(MONTH FROM NEW.date);
    END IF;

    SELECT company_id INTO v_company_id FROM public.profiles WHERE id = v_employee_id;

    IF v_company_id IS NULL THEN
        RETURN NULL; -- Cannot update if company_id is unknown
    END IF;

    v_start_of_month := make_date(v_year, v_month_num, 1);
    v_end_of_month := (v_start_of_month + INTERVAL '1 month' - INTERVAL '1 day')::DATE;

    -- Recalculate total_hours and total_costs for the month and employee
    FOR v_rec IN
        SELECT
            we.hours,
            we.date,
            we.entry_type,
            we.paid_leave,
            we.project_id
        FROM public.work_entries we
        WHERE we.user_id = v_employee_id
          AND we.date >= v_start_of_month
          AND we.date <= v_end_of_month
    LOOP
        IF v_rec.entry_type = 'hours' AND v_rec.hours IS NOT NULL THEN
            v_total_hours := v_total_hours + v_rec.hours;
            v_hourly_rate := public.get_hourly_rate_for_user_at_date(v_employee_id, v_rec.date);
            v_total_costs := v_total_costs + (v_rec.hours * v_hourly_rate);
        ELSIF v_rec.entry_type = 'leave' AND v_rec.paid_leave IS TRUE THEN
            -- Assuming 8 hours per paid leave day for cost calculation
            v_total_hours := v_total_hours + 8;
            v_hourly_rate := public.get_hourly_rate_for_user_at_date(v_employee_id, v_rec.date);
            v_total_costs := v_total_costs + (8 * v_hourly_rate);
        END IF;

        -- Collect assigned projects
        IF v_rec.project_id IS NOT NULL THEN
            -- Correctly append to the JSONB array
            v_assigned_projects := v_assigned_projects || jsonb_build_object('id', p.id, 'name', p.name)
            FROM public.projects p
            WHERE p.id = v_rec.project_id
            AND NOT EXISTS (SELECT 1 FROM jsonb_array_elements(v_assigned_projects) AS elem WHERE elem->>'id' = p.id::TEXT);
        END IF;
    END LOOP;

    -- Calculate average daily hours
    v_working_days_in_month := public.calculate_working_days_in_month(v_year, v_month_num);
    IF v_working_days_in_month > 0 THEN
        v_avg_daily_hours := v_total_hours / v_working_days_in_month;
    ELSE
        v_avg_daily_hours := 0;
    END IF;

    -- UPSERT into employee_summary
    INSERT INTO public.employee_summary (employee_id, month, company_id, total_hours, total_costs, avg_daily_hours, assigned_projects, updated_at)
    VALUES (v_employee_id, v_month, v_company_id, v_total_hours, v_total_costs, v_avg_daily_hours, v_assigned_projects, NOW())
    ON CONFLICT (employee_id, month) DO UPDATE
    SET
        total_hours = EXCLUDED.total_hours,
        total_costs = EXCLUDED.total_costs,
        avg_daily_hours = EXCLUDED.avg_daily_hours,
        assigned_projects = EXCLUDED.assigned_projects,
        updated_at = EXCLUDED.updated_at;

    RETURN NULL;
END;
$function$;