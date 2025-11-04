CREATE OR REPLACE FUNCTION public.update_monthly_totals_summary()
RETURNS TRIGGER
LANGUAGE PLPGSQL
SECURITY DEFINER SET search_path = ''
AS $$
DECLARE
    v_month TEXT;
    v_company_id UUID;
    v_year INTEGER;
    v_month_num INTEGER;
    v_total_hours NUMERIC := 0;
    v_total_labor_costs NUMERIC := 0;
    v_total_material_costs NUMERIC := 0;
    v_total_other_costs NUMERIC := 0;
    v_total_revenue NUMERIC := 0;
    v_total_expenses NUMERIC := 0;
    v_total_profit NUMERIC := 0;
    v_rec RECORD;
    v_hourly_rate NUMERIC;
    v_start_of_month DATE;
    v_end_of_month DATE;
    v_event_date DATE; -- New variable to hold the correct date
    v_project_id UUID; -- New variable to hold the project_id
    v_user_id UUID;    -- New variable to hold the user_id
BEGIN
    IF TG_OP = 'DELETE' THEN
        IF TG_TABLE_NAME = 'work_entries' THEN
            v_event_date := OLD.date;
            v_project_id := OLD.project_id;
            v_user_id := OLD.user_id;
        ELSIF TG_TABLE_NAME = 'project_expenses' THEN
            v_event_date := OLD.date;
            v_project_id := OLD.project_id;
            v_user_id := NULL; -- Project expenses don't have a user_id directly
        ELSIF TG_TABLE_NAME = 'project_invoices' THEN
            v_event_date := OLD.invoice_date; -- Use invoice_date for project_invoices
            v_project_id := OLD.project_id;
            v_user_id := OLD.created_by_user_id; -- Use created_by_user_id for project_invoices
        ELSE
            RETURN NULL; -- Unknown table, do nothing
        END IF;
    ELSE -- INSERT or UPDATE
        IF TG_TABLE_NAME = 'work_entries' THEN
            v_event_date := NEW.date;
            v_project_id := NEW.project_id;
            v_user_id := NEW.user_id;
        ELSIF TG_TABLE_NAME = 'project_expenses' THEN
            v_event_date := NEW.date;
            v_project_id := NEW.project_id;
            v_user_id := NULL;
        ELSIF TG_TABLE_NAME = 'project_invoices' THEN
            v_event_date := NEW.invoice_date;
            v_project_id := NEW.project_id;
            v_user_id := NEW.created_by_user_id;
        ELSE
            RETURN NULL; -- Unknown table, do nothing
        END IF;
    END IF;

    -- Now use v_event_date, v_project_id, v_user_id
    v_month := TO_CHAR(v_event_date, 'YYYY-MM');
    v_year := EXTRACT(YEAR FROM v_event_date);
    v_month_num := EXTRACT(MONTH FROM v_event_date);

    -- Determine v_company_id based on project_id or user_id
    IF v_project_id IS NOT NULL THEN
        SELECT company_id INTO v_company_id FROM public.projects WHERE id = v_project_id;
    ELSIF v_user_id IS NOT NULL THEN
        SELECT company_id INTO v_company_id FROM public.profiles WHERE id = v_user_id;
    ELSE
        RETURN NULL; -- Cannot update if company_id is unknown
    END IF;

    IF v_company_id IS NULL THEN
        RETURN NULL; -- Cannot update if company_id is unknown
    END IF;

    v_start_of_month := make_date(v_year, v_month_num, 1);
    v_end_of_month := (v_start_of_month + INTERVAL '1 month' - INTERVAL '1 day')::DATE;

    -- Recalculate total_hours and total_labor_costs for the month and company
    v_total_hours := 0;
    v_total_labor_costs := 0;
    FOR v_rec IN
        SELECT
            we.user_id,
            we.hours,
            we.date,
            we.entry_type,
            we.paid_leave
        FROM public.work_entries we
        JOIN public.profiles p ON we.user_id = p.id
        WHERE p.company_id = v_company_id
          AND we.date >= v_start_of_month
          AND we.date <= v_end_of_month
    LOOP
        IF v_rec.entry_type = 'hours' AND v_rec.hours IS NOT NULL THEN
            v_total_hours := v_total_hours + v_rec.hours;
            v_hourly_rate := public.get_hourly_rate_for_user_at_date(v_rec.user_id, v_rec.date);
            v_total_labor_costs := v_total_labor_costs + (v_rec.hours * v_hourly_rate);
        ELSIF v_rec.entry_type = 'leave' AND v_rec.paid_leave IS TRUE THEN
            v_total_hours := v_total_hours + 8;
            v_hourly_rate := public.get_hourly_rate_for_user_at_date(v_rec.user_id, v_rec.date);
            v_total_labor_costs := v_total_labor_costs + (8 * v_hourly_rate);
        END IF;
    END LOOP;

    -- Recalculate total_material_costs and total_other_costs for the month and company
    SELECT
        COALESCE(SUM(CASE WHEN pe.category = 'material' THEN pe.amount ELSE 0 END), 0),
        COALESCE(SUM(CASE WHEN pe.category <> 'material' THEN pe.amount ELSE 0 END), 0)
    INTO
        v_total_material_costs,
        v_total_other_costs
    FROM public.project_expenses pe
    JOIN public.projects pr ON pe.project_id = pr.id
    WHERE pr.company_id = v_company_id
      AND pe.date >= v_start_of_month
      AND pe.date <= v_end_of_month;

    -- Recalculate total_revenue from project_invoices for the month and company
    SELECT COALESCE(SUM(pi.amount), 0)
    INTO v_total_revenue
    FROM public.project_invoices pi
    JOIN public.projects pr ON pi.project_id = pr.id
    WHERE pr.company_id = v_company_id
      AND pi.invoice_date >= v_start_of_month
      AND pi.invoice_date <= v_end_of_month;

    v_total_expenses := v_total_labor_costs + v_total_material_costs + v_total_other_costs;
    v_total_profit := v_total_revenue - v_total_expenses;

    -- UPSERT into monthly_totals
    INSERT INTO public.monthly_totals (month, company_id, total_hours, total_labor_costs, total_expenses, total_revenue, total_profit, updated_at)
    VALUES (v_month, v_company_id, v_total_hours, v_total_labor_costs, v_total_expenses, v_total_revenue, v_total_profit, NOW())
    ON CONFLICT (month, company_id) DO UPDATE
    SET
        total_hours = EXCLUDED.total_hours,
        total_labor_costs = EXCLUDED.total_labor_costs,
        total_expenses = EXCLUDED.total_expenses,
        total_revenue = EXCLUDED.total_revenue,
        total_profit = EXCLUDED.total_profit,
        updated_at = EXCLUDED.updated_at;

    RETURN NULL;
END;
$$;