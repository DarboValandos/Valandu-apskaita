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
    v_event_date DATE;
    
    -- Diff variables for incremental update
    diff_total_hours NUMERIC := 0;
    diff_total_costs NUMERIC := 0;
    
    -- Helper variables for work_entries
    old_hours_contrib NUMERIC := 0;
    new_hours_contrib NUMERIC := 0;
    old_cost_contrib NUMERIC := 0;
    new_cost_contrib NUMERIC := 0;
    hourly_rate NUMERIC;
    
    -- For recalculating assigned_projects (this part still needs full scan for accuracy)
    v_start_of_month DATE;
    v_end_of_month DATE;
    v_year INTEGER;
    v_month_num INTEGER;
    v_assigned_projects JSONB := '[]'::jsonb;
    v_rec RECORD;
BEGIN
    -- Determine event date and employee_id based on the triggering table and operation
    IF TG_OP = 'DELETE' THEN
        IF TG_TABLE_NAME = 'work_entries' THEN
            v_employee_id := OLD.user_id;
            v_event_date := OLD.date;
        ELSIF TG_TABLE_NAME = 'employee_salaries' THEN
            v_employee_id := OLD.user_id;
            v_event_date := OLD.effective_date; -- Use effective_date for salary changes
        ELSE
            RETURN NULL; -- Unknown table, do nothing
        END IF;
    ELSE -- INSERT or UPDATE
        IF TG_TABLE_NAME = 'work_entries' THEN
            v_employee_id := NEW.user_id;
            v_event_date := NEW.date;
        ELSIF TG_TABLE_NAME = 'employee_salaries' THEN
            v_employee_id := NEW.user_id;
            v_event_date := NEW.effective_date; -- Use effective_date for salary changes
        ELSE
            RETURN NULL; -- Unknown table, do nothing
        END IF;
    END IF;

    SELECT company_id INTO v_company_id FROM public.profiles WHERE id = v_employee_id;

    IF v_company_id IS NULL THEN
        RETURN NULL; -- Cannot update if company_id is unknown
    END IF;

    v_month := TO_CHAR(v_event_date, 'YYYY-MM');
    v_year := EXTRACT(YEAR FROM v_event_date);
    v_month_num := EXTRACT(MONTH FROM v_event_date);
    v_start_of_month := make_date(v_year, v_month_num, 1);
    v_end_of_month := (v_start_of_month + INTERVAL '1 month' - INTERVAL '1 day')::DATE;

    -- Calculate diffs based on table and operation
    IF TG_TABLE_NAME = 'work_entries' THEN
        IF TG_OP = 'INSERT' THEN
            IF NEW.entry_type = 'hours' AND NEW.hours IS NOT NULL THEN
                diff_total_hours := NEW.hours;
                hourly_rate := public.get_hourly_rate_for_user_at_date(NEW.user_id, NEW.date);
                diff_total_costs := NEW.hours * hourly_rate;
            ELSIF NEW.entry_type = 'leave' AND NEW.paid_leave IS TRUE THEN
                diff_total_hours := 8; -- Assuming 8 hours per paid leave day
                hourly_rate := public.get_hourly_rate_for_user_at_date(NEW.user_id, NEW.date);
                diff_total_costs := 8 * hourly_rate;
            END IF;
        ELSIF TG_OP = 'UPDATE' THEN
            -- Calculate old contribution
            IF OLD.entry_type = 'hours' AND OLD.hours IS NOT NULL THEN
                old_hours_contrib := OLD.hours;
                hourly_rate := public.get_hourly_rate_for_user_at_date(OLD.user_id, OLD.date);
                old_cost_contrib := OLD.hours * hourly_rate;
            ELSIF OLD.entry_type = 'leave' AND OLD.paid_leave IS TRUE THEN
                old_hours_contrib := 8;
                hourly_rate := public.get_hourly_rate_for_user_at_date(OLD.user_id, OLD.date);
                old_cost_contrib := 8 * hourly_rate;
            END IF;

            -- Calculate new contribution
            IF NEW.entry_type = 'hours' AND NEW.hours IS NOT NULL THEN
                new_hours_contrib := NEW.hours;
                hourly_rate := public.get_hourly_rate_for_user_at_date(NEW.user_id, NEW.date);
                new_cost_contrib := NEW.hours * hourly_rate;
            ELSIF NEW.entry_type = 'leave' AND NEW.paid_leave IS TRUE THEN
                new_hours_contrib := 8;
                hourly_rate := public.get_hourly_rate_for_user_at_date(NEW.user_id, NEW.date);
                new_cost_contrib := 8 * hourly_rate;
            END IF;

            diff_total_hours := new_hours_contrib - old_hours_contrib;
            diff_total_costs := new_cost_contrib - old_cost_contrib;

        ELSIF TG_OP = 'DELETE' THEN
            IF OLD.entry_type = 'hours' AND OLD.hours IS NOT NULL THEN
                diff_total_hours := -OLD.hours;
                hourly_rate := public.get_hourly_rate_for_user_at_date(OLD.user_id, OLD.date);
                diff_total_costs := -OLD.hours * hourly_rate;
            ELSIF OLD.entry_type = 'leave' AND OLD.paid_leave IS TRUE THEN
                diff_total_hours := -8;
                hourly_rate := public.get_hourly_rate_for_user_at_date(OLD.user_id, OLD.date);
                diff_total_costs := -8 * hourly_rate;
            END IF;
        END IF;
    ELSIF TG_TABLE_NAME = 'employee_salaries' THEN
        -- Salary changes require recalculating costs for the entire month for the affected employee
        -- This is a case where full recalculation for the employee's month is simpler than diffing
        -- We will update the employee_summary with the new totals after recalculating
        -- For now, set diffs to 0 and let the full recalculation logic handle it below
        diff_total_hours := 0;
        diff_total_costs := 0;
    END IF;

    -- Recalculate assigned_projects and avg_daily_hours for the month and employee
    -- This part still requires a full scan for the specific employee for the month
    -- as incremental updates for JSONB arrays and averages are complex.
    v_assigned_projects := '[]'::jsonb;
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
        -- Collect assigned projects
        IF v_rec.project_id IS NOT NULL THEN
            v_assigned_projects := v_assigned_projects || jsonb_build_object('id', p.id, 'name', p.name)
            FROM public.projects p
            WHERE p.id = v_rec.project_id
            AND NOT EXISTS (SELECT 1 FROM jsonb_array_elements(v_assigned_projects) AS elem WHERE elem->>'id' = p.id::TEXT);
        END IF;
    END LOOP;

    -- Calculate total_hours and total_costs for the month and employee (full recalculation for this part)
    -- This is necessary if a salary changes or if the incremental diffs are not sufficient for avg_daily_hours
    DECLARE
        recalc_total_hours NUMERIC := 0;
        recalc_total_costs NUMERIC := 0;
        recalc_working_days_in_month INTEGER;
        recalc_avg_daily_hours NUMERIC := 0;
    BEGIN
        FOR v_rec IN
            SELECT
                we.hours,
                we.date,
                we.entry_type,
                we.paid_leave
            FROM public.work_entries we
            WHERE we.user_id = v_employee_id
              AND we.date >= v_start_of_month
              AND we.date <= v_end_of_month
        LOOP
            IF v_rec.entry_type = 'hours' AND v_rec.hours IS NOT NULL THEN
                recalc_total_hours := recalc_total_hours + v_rec.hours;
                hourly_rate := public.get_hourly_rate_for_user_at_date(v_employee_id, v_rec.date);
                recalc_total_costs := recalc_total_costs + (v_rec.hours * hourly_rate);
            ELSIF v_rec.entry_type = 'leave' AND v_rec.paid_leave IS TRUE THEN
                recalc_total_hours := recalc_total_hours + 8;
                hourly_rate := public.get_hourly_rate_for_user_at_date(v_employee_id, v_rec.date);
                recalc_total_costs := recalc_total_costs + (8 * hourly_rate);
            END IF;
        END LOOP;

        recalc_working_days_in_month := public.calculate_working_days_in_month(v_year, v_month_num);
        IF recalc_working_days_in_month > 0 THEN
            recalc_avg_daily_hours := recalc_total_hours / recalc_working_days_in_month;
        ELSE
            recalc_avg_daily_hours := 0;
        END IF;

        -- UPSERT into employee_summary
        INSERT INTO public.employee_summary (employee_id, month, company_id, total_hours, total_costs, avg_daily_hours, assigned_projects, updated_at)
        VALUES (v_employee_id, v_month, v_company_id, recalc_total_hours, recalc_total_costs, recalc_avg_daily_hours, v_assigned_projects, NOW())
        ON CONFLICT (employee_id, month) DO UPDATE
        SET
            total_hours = EXCLUDED.total_hours,
            total_costs = EXCLUDED.total_costs,
            avg_daily_hours = EXCLUDED.avg_daily_hours,
            assigned_projects = EXCLUDED.assigned_projects,
            updated_at = EXCLUDED.updated_at;
    END;

    RETURN NULL;
END;
$function$;

-- Drop existing triggers for employee_summary_data to re-create them
DROP TRIGGER IF EXISTS on_work_entry_employee_summary_change ON public.work_entries;
DROP TRIGGER IF EXISTS on_employee_salary_employee_summary_change ON public.employee_salaries;

-- Re-create triggers for INSERT, UPDATE, DELETE on work_entries
CREATE TRIGGER on_work_entry_employee_summary_change
AFTER INSERT OR UPDATE OR DELETE ON public.work_entries
FOR EACH ROW EXECUTE FUNCTION public.update_employee_summary_data();

-- Re-create triggers for INSERT, UPDATE, DELETE on employee_salaries
CREATE TRIGGER on_employee_salary_employee_summary_change
AFTER INSERT OR UPDATE OR DELETE ON public.employee_salaries
FOR EACH ROW EXECUTE FUNCTION public.update_employee_summary_data();