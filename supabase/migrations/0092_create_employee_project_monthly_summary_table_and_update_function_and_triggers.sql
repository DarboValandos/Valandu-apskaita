-- Create the employee_project_monthly_summary table
CREATE TABLE public.employee_project_monthly_summary (
    id uuid PRIMARY KEY DEFAULT uuid_generate_v4(),
    employee_id uuid REFERENCES public.profiles(id) ON DELETE CASCADE NOT NULL,
    company_id uuid REFERENCES public.companies(id) ON DELETE CASCADE NOT NULL,
    project_id uuid REFERENCES public.projects(id) ON DELETE CASCADE, -- Can be NULL for non-project work
    month text NOT NULL, -- YYYY-MM format
    year int NOT NULL,
    month_num int NOT NULL,
    total_hours numeric(10, 1) DEFAULT 0.0 NOT NULL,
    normal_hours numeric(10, 1) DEFAULT 0.0 NOT NULL,
    overtime_hours numeric(10, 1) DEFAULT 0.0 NOT NULL,
    total_cost numeric(10, 2) DEFAULT 0.00 NOT NULL,
    has_unspecified_rate boolean DEFAULT FALSE NOT NULL,
    last_updated timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT unique_employee_project_month UNIQUE (employee_id, project_id, month)
);

ALTER TABLE public.employee_project_monthly_summary ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Employees can view their own project monthly summaries"
ON public.employee_project_monthly_summary FOR SELECT
TO authenticated
USING (
    auth.uid() = employee_id
);

CREATE POLICY "Managers can view their company's employee project monthly summaries"
ON public.employee_project_monthly_summary FOR SELECT
TO authenticated
USING (
    EXISTS (
        SELECT 1
        FROM public.profiles
        WHERE id = auth.uid()
          AND (role = 'manager' OR role = 'admin')
          AND company_id = employee_project_monthly_summary.company_id
    )
);

CREATE POLICY "Admins can view all employee project monthly summaries"
ON public.employee_project_monthly_summary FOR SELECT
TO authenticated
USING (
    EXISTS (
        SELECT 1
        FROM public.profiles
        WHERE id = auth.uid()
          AND role = 'admin'
    )
);

-- Function to calculate working days for a given month and year
CREATE OR REPLACE FUNCTION public.calculate_working_days(p_year int, p_month int)
RETURNS int
LANGUAGE plpgsql
AS $$
DECLARE
    v_start_date date;
    v_end_date date;
    v_working_days int := 0;
    v_current_date date;
BEGIN
    v_start_date := make_date(p_year, p_month, 1);
    v_end_date := (v_start_date + INTERVAL '1 month' - INTERVAL '1 day')::date;

    v_current_date := v_start_date;
    WHILE v_current_date <= v_end_date LOOP
        IF EXTRACT(ISODOW FROM v_current_date) BETWEEN 1 AND 5 THEN -- Monday to Friday
            -- Check if it's a public holiday (simplified, assuming a public.holidays table or similar logic)
            -- For now, we'll assume no public holidays are excluded in this function
            v_working_days := v_working_days + 1;
        END IF;
        v_current_date := v_current_date + INTERVAL '1 day';
    END LOOP;

    RETURN v_working_days;
END;
$$;

-- Function to get the effective hourly rate for an employee on a specific date
CREATE OR REPLACE FUNCTION public.get_effective_hourly_rate(p_user_id uuid, p_date date)
RETURNS numeric
LANGUAGE plpgsql
AS $$
DECLARE
    v_hourly_rate numeric(10, 2);
BEGIN
    SELECT hourly_rate
    INTO v_hourly_rate
    FROM public.employee_salaries
    WHERE user_id = p_user_id
      AND effective_date <= p_date
    ORDER BY effective_date DESC, created_at DESC -- Use created_at for tie-breaking
    LIMIT 1;

    RETURN COALESCE(v_hourly_rate, 0); -- Return 0 if no rate found
END;
$$;

-- Function to update employee_project_monthly_summary
CREATE OR REPLACE FUNCTION public.update_employee_project_monthly_summary()
RETURNS trigger
LANGUAGE plpgsql
AS $$
DECLARE
    r record;
    v_employee_id uuid;
    v_company_id uuid;
    v_project_id uuid;
    v_month text;
    v_year int;
    v_month_num int;
    v_start_of_month date;
    v_end_of_month date;
    v_base_monthly_norm_hours numeric(10, 1);
    v_adjusted_monthly_norm numeric(10, 1);
    v_actual_worked_hours_only_for_month numeric(10, 1);
    v_total_paid_leave_hours_for_month numeric(10, 1);
    v_total_absence_working_days_for_month int;
    v_employee_total_billable_hours_for_month numeric(10, 1);
    v_employee_normal_hours_for_month numeric(10, 1);
    v_employee_overtime_hours_for_month numeric(10, 1);
    v_employee_total_labor_cost_for_month numeric(10, 2);
    v_has_unspecified_rate_for_month boolean;
    v_representative_hourly_rate numeric(10, 2);
    v_project_specific_hours numeric(10, 1);
    v_project_specific_cost numeric(10, 2);
    v_project_exists boolean;
BEGIN
    -- Determine which rows to process based on the trigger event
    IF TG_OP = 'DELETE' THEN
        r := OLD;
    ELSE
        r := NEW;
    END IF;

    v_employee_id := r.user_id;
    v_month := to_char(r.date, 'YYYY-MM');
    v_year := EXTRACT(YEAR FROM r.date);
    v_month_num := EXTRACT(MONTH FROM r.date);
    v_start_of_month := date_trunc('month', r.date)::date;
    v_end_of_month := (date_trunc('month', r.date) + INTERVAL '1 month - 1 day')::date;

    -- Get employee's company_id
    SELECT company_id INTO v_company_id FROM public.profiles WHERE id = v_employee_id;
    IF v_company_id IS NULL THEN
        RAISE WARNING 'Employee % has no company_id. Skipping summary update.', v_employee_id;
        RETURN r;
    END IF;

    -- Get monthly norm for the company
    SELECT hours_norm INTO v_base_monthly_norm_hours
    FROM public.monthly_norms
    WHERE company_id = v_company_id AND year = v_year AND month = v_month_num
    LIMIT 1;

    IF v_base_monthly_norm_hours IS NULL THEN
        -- Default to 8 hours per working day if no specific norm is set
        v_base_monthly_norm_hours := public.calculate_working_days(v_year, v_month_num) * 8;
    END IF;

    -- Recalculate for all projects and NULL project_id for this employee and month
    FOR v_project_id IN
        SELECT DISTINCT project_id FROM public.work_entries
        WHERE user_id = v_employee_id
          AND date BETWEEN v_start_of_month AND v_end_of_month
        UNION ALL
        SELECT NULL WHERE EXISTS (
            SELECT 1 FROM public.work_entries
            WHERE user_id = v_employee_id
              AND date BETWEEN v_start_of_month AND v_end_of_month
              AND project_id IS NULL
        )
    LOOP
        -- Initialize variables for current project_id scope
        v_actual_worked_hours_only_for_month := 0;
        v_total_paid_leave_hours_for_month := 0;
        v_total_absence_working_days_for_month := 0;
        v_has_unspecified_rate_for_month := FALSE;
        v_employee_total_labor_cost_for_month := 0;
        v_project_specific_hours := 0;
        v_project_specific_cost := 0;

        -- Calculate overall monthly values for the employee (across all projects for norm calculation)
        SELECT
            COALESCE(SUM(CASE WHEN we.entry_type = 'hours' AND we.hours IS NOT NULL THEN we.hours ELSE 0 END), 0),
            COALESCE(SUM(CASE WHEN we.entry_type = 'leave' AND we.paid_leave THEN 8 ELSE 0 END), 0), -- Assuming 8 hours per paid leave day
            COALESCE(COUNT(DISTINCT we.date) FILTER (WHERE (we.entry_type = 'leave' OR we.entry_type = 'absence' OR we.entry_type = 'no_show') AND EXTRACT(ISODOW FROM we.date) BETWEEN 1 AND 5)), -- Count working days for absence/leave
            public.get_effective_hourly_rate(v_employee_id, v_end_of_month)
        INTO
            v_actual_worked_hours_only_for_month,
            v_total_paid_leave_hours_for_month,
            v_total_absence_working_days_for_month,
            v_representative_hourly_rate
        FROM public.work_entries we
        WHERE we.user_id = v_employee_id
          AND we.date BETWEEN v_start_of_month AND v_end_of_month;

        IF v_representative_hourly_rate = 0 THEN
            v_has_unspecified_rate_for_month := TRUE;
        END IF;

        v_adjusted_monthly_norm := GREATEST(0, v_base_monthly_norm_hours - (v_total_absence_working_days_for_month * 8));
        v_employee_total_billable_hours_for_month := v_actual_worked_hours_only_for_month + v_total_paid_leave_hours_for_month;
        v_employee_normal_hours_for_month := LEAST(v_employee_total_billable_hours_for_month, v_adjusted_monthly_norm);
        v_employee_overtime_hours_for_month := GREATEST(0, v_employee_total_billable_hours_for_month - v_adjusted_monthly_norm);

        IF NOT v_has_unspecified_rate_for_month THEN
            v_employee_total_labor_cost_for_month :=
                (v_employee_normal_hours_for_month * v_representative_hourly_rate) +
                (v_employee_overtime_hours_for_month * v_representative_hourly_rate * 1.5);
        ELSE
            v_employee_total_labor_cost_for_month := 0;
        END IF;

        -- Calculate project-specific hours and cost
        SELECT
            COALESCE(SUM(we.hours), 0),
            COALESCE(SUM(we.hours * public.get_effective_hourly_rate(we.user_id, we.date)), 0)
        INTO
            v_project_specific_hours,
            v_project_specific_cost
        FROM public.work_entries we
        WHERE we.user_id = v_employee_id
          AND we.date BETWEEN v_start_of_month AND v_end_of_month
          AND we.entry_type = 'hours'
          AND we.project_id IS NOT DISTINCT FROM v_project_id; -- Handles NULL project_id correctly

        -- Insert or update the summary for this employee, project, and month
        INSERT INTO public.employee_project_monthly_summary (
            employee_id, company_id, project_id, month, year, month_num,
            total_hours, normal_hours, overtime_hours, total_cost, has_unspecified_rate, last_updated
        ) VALUES (
            v_employee_id, v_company_id, v_project_id, v_month, v_year, v_month_num,
            v_project_specific_hours, -- Project-specific total hours
            LEAST(v_project_specific_hours, v_adjusted_monthly_norm), -- Project-specific normal hours (simplified)
            GREATEST(0, v_project_specific_hours - v_adjusted_monthly_norm), -- Project-specific overtime hours (simplified)
            v_project_specific_cost, -- Project-specific cost
            v_has_unspecified_rate_for_month,
            now()
        )
        ON CONFLICT (employee_id, project_id, month) DO UPDATE SET
            total_hours = EXCLUDED.total_hours,
            normal_hours = EXCLUDED.normal_hours,
            overtime_hours = EXCLUDED.overtime_hours,
            total_cost = EXCLUDED.total_cost,
            has_unspecified_rate = EXCLUDED.has_unspecified_rate,
            last_updated = EXCLUDED.last_updated;
    END LOOP;

    -- Delete summary entries for projects that no longer have work entries in the month
    DELETE FROM public.employee_project_monthly_summary
    WHERE employee_id = v_employee_id
      AND month = v_month
      AND NOT EXISTS (
          SELECT 1 FROM public.work_entries we
          WHERE we.user_id = v_employee_id
            AND we.date BETWEEN v_start_of_month AND v_end_of_month
            AND we.project_id IS NOT DISTINCT FROM employee_project_monthly_summary.project_id
      );

    RETURN r;
END;
$$;

-- Trigger for work_entries table
CREATE TRIGGER on_work_entries_change
AFTER INSERT OR UPDATE OR DELETE ON public.work_entries
FOR EACH ROW EXECUTE FUNCTION public.update_employee_project_monthly_summary();

-- Trigger for employee_salaries table (if salary changes, costs need recalculation)
CREATE TRIGGER on_employee_salaries_change
AFTER INSERT OR UPDATE OR DELETE ON public.employee_salaries
FOR EACH ROW EXECUTE FUNCTION public.update_employee_project_monthly_summary();

-- Trigger for monthly_norms table (if norm changes, normal/overtime hours need recalculation)
CREATE TRIGGER on_monthly_norms_change
AFTER INSERT OR UPDATE OR DELETE ON public.monthly_norms
FOR EACH ROW EXECUTE FUNCTION public.update_employee_project_monthly_summary();