CREATE OR REPLACE FUNCTION public.update_monthly_totals_summary()
RETURNS TRIGGER
LANGUAGE PLPGSQL
SECURITY DEFINER
SET search_path TO ''
AS $function$
DECLARE
    v_month TEXT;
    v_company_id UUID;
    v_event_date DATE;
    
    -- Diff variables for incremental update
    diff_total_hours NUMERIC := 0;
    diff_total_labor_costs NUMERIC := 0;
    diff_total_material_costs NUMERIC := 0;
    diff_total_other_costs NUMERIC := 0;
    diff_total_revenue NUMERIC := 0;
    
    -- Helper variables for work_entries
    old_hours_contrib NUMERIC := 0;
    new_hours_contrib NUMERIC := 0;
    old_labor_cost_contrib NUMERIC := 0;
    new_labor_cost_contrib NUMERIC := 0;
    hourly_rate NUMERIC;
BEGIN
    -- Determine event date and company_id based on the triggering table and operation
    IF TG_OP = 'DELETE' THEN
        IF TG_TABLE_NAME = 'work_entries' THEN
            v_event_date := OLD.date;
            SELECT company_id INTO v_company_id FROM public.profiles WHERE id = OLD.user_id;
        ELSIF TG_TABLE_NAME = 'project_expenses' THEN
            v_event_date := OLD.date;
            SELECT company_id INTO v_company_id FROM public.projects WHERE id = OLD.project_id;
        ELSIF TG_TABLE_NAME = 'project_invoices' THEN
            v_event_date := OLD.invoice_date;
            SELECT company_id INTO v_company_id FROM public.projects WHERE id = OLD.project_id;
        ELSE
            RETURN NULL; -- Unknown table, do nothing
        END IF;
    ELSE -- INSERT or UPDATE
        IF TG_TABLE_NAME = 'work_entries' THEN
            v_event_date := NEW.date;
            SELECT company_id INTO v_company_id FROM public.profiles WHERE id = NEW.user_id;
        ELSIF TG_TABLE_NAME = 'project_expenses' THEN
            v_event_date := NEW.date;
            SELECT company_id INTO v_company_id FROM public.projects WHERE id = NEW.project_id;
        ELSIF TG_TABLE_NAME = 'project_invoices' THEN
            v_event_date := NEW.invoice_date;
            SELECT company_id INTO v_company_id FROM public.projects WHERE id = NEW.project_id;
        ELSE
            RETURN NULL; -- Unknown table, do nothing
        END IF;
    END IF;

    IF v_company_id IS NULL THEN
        RETURN NULL; -- Cannot update if company_id is unknown
    END IF;

    v_month := TO_CHAR(v_event_date, 'YYYY-MM');

    -- Calculate diffs based on table and operation
    IF TG_TABLE_NAME = 'work_entries' THEN
        IF TG_OP = 'INSERT' THEN
            IF NEW.entry_type = 'hours' AND NEW.hours IS NOT NULL THEN
                diff_total_hours := NEW.hours;
                hourly_rate := public.get_hourly_rate_for_user_at_date(NEW.user_id, NEW.date);
                diff_total_labor_costs := NEW.hours * hourly_rate;
            ELSIF NEW.entry_type = 'leave' AND NEW.paid_leave IS TRUE THEN
                diff_total_hours := 8; -- Assuming 8 hours per paid leave day
                hourly_rate := public.get_hourly_rate_for_user_at_date(NEW.user_id, NEW.date);
                diff_total_labor_costs := 8 * hourly_rate;
            END IF;
        ELSIF TG_OP = 'UPDATE' THEN
            -- Calculate old contribution
            IF OLD.entry_type = 'hours' AND OLD.hours IS NOT NULL THEN
                old_hours_contrib := OLD.hours;
                hourly_rate := public.get_hourly_rate_for_user_at_date(OLD.user_id, OLD.date);
                old_labor_cost_contrib := OLD.hours * hourly_rate;
            ELSIF OLD.entry_type = 'leave' AND OLD.paid_leave IS TRUE THEN
                old_hours_contrib := 8;
                hourly_rate := public.get_hourly_rate_for_user_at_date(OLD.user_id, OLD.date);
                old_labor_cost_contrib := 8 * hourly_rate;
            END IF;

            -- Calculate new contribution
            IF NEW.entry_type = 'hours' AND NEW.hours IS NOT NULL THEN
                new_hours_contrib := NEW.hours;
                hourly_rate := public.get_hourly_rate_for_user_at_date(NEW.user_id, NEW.date);
                new_labor_cost_contrib := NEW.hours * hourly_rate;
            ELSIF NEW.entry_type = 'leave' AND NEW.paid_leave IS TRUE THEN
                new_hours_contrib := 8;
                hourly_rate := public.get_hourly_rate_for_user_at_date(NEW.user_id, NEW.date);
                new_labor_cost_contrib := 8 * hourly_rate;
            END IF;

            diff_total_hours := new_hours_contrib - old_hours_contrib;
            diff_total_labor_costs := new_labor_cost_contrib - old_labor_cost_contrib;

        ELSIF TG_OP = 'DELETE' THEN
            IF OLD.entry_type = 'hours' AND OLD.hours IS NOT NULL THEN
                diff_total_hours := -OLD.hours;
                hourly_rate := public.get_hourly_rate_for_user_at_date(OLD.user_id, OLD.date);
                diff_total_labor_costs := -OLD.hours * hourly_rate;
            ELSIF OLD.entry_type = 'leave' AND OLD.paid_leave IS TRUE THEN
                diff_total_hours := -8;
                hourly_rate := public.get_hourly_rate_for_user_at_date(OLD.user_id, OLD.date);
                diff_total_labor_costs := -8 * hourly_rate;
            END IF;
        END IF;
    ELSIF TG_TABLE_NAME = 'project_expenses' THEN
        IF TG_OP = 'INSERT' THEN
            IF NEW.category = 'material' THEN
                diff_total_material_costs := NEW.amount;
            ELSE
                diff_total_other_costs := NEW.amount;
            END IF;
        ELSIF TG_OP = 'UPDATE' THEN
            IF OLD.category = 'material' THEN
                diff_total_material_costs := -OLD.amount;
            ELSE
                diff_total_other_costs := -OLD.amount;
            END IF;
            IF NEW.category = 'material' THEN
                diff_total_material_costs := diff_total_material_costs + NEW.amount;
            ELSE
                diff_total_other_costs := diff_total_other_costs + NEW.amount;
            END IF;
        ELSIF TG_OP = 'DELETE' THEN
            IF OLD.category = 'material' THEN
                diff_total_material_costs := -OLD.amount;
            ELSE
                diff_total_other_costs := -OLD.amount;
            END IF;
        END IF;
    ELSIF TG_TABLE_NAME = 'project_invoices' THEN
        IF TG_OP = 'INSERT' THEN
            diff_total_revenue := NEW.amount;
        ELSIF TG_OP = 'UPDATE' THEN
            diff_total_revenue := NEW.amount - OLD.amount;
        ELSIF TG_OP = 'DELETE' THEN
            diff_total_revenue := -OLD.amount;
        END IF;
    END IF;

    -- UPSERT into monthly_totals with incremental updates
    INSERT INTO public.monthly_totals (month, company_id, total_hours, total_labor_costs, total_material_costs, total_other_costs, total_revenue, total_expenses, total_profit, updated_at)
    VALUES (
        v_month,
        v_company_id,
        diff_total_hours,
        diff_total_labor_costs,
        diff_total_material_costs,
        diff_total_other_costs,
        diff_total_revenue,
        diff_total_labor_costs + diff_total_material_costs + diff_total_other_costs, -- Initial total_expenses diff
        diff_total_revenue - (diff_total_labor_costs + diff_total_material_costs + diff_total_other_costs), -- Initial total_profit diff
        NOW()
    )
    ON CONFLICT (month, company_id) DO UPDATE
    SET
        total_hours = COALESCE(monthly_totals.total_hours, 0) + EXCLUDED.total_hours,
        total_labor_costs = COALESCE(monthly_totals.total_labor_costs, 0) + EXCLUDED.total_labor_costs,
        total_material_costs = COALESCE(monthly_totals.total_material_costs, 0) + EXCLUDED.total_material_costs,
        total_other_costs = COALESCE(monthly_totals.total_other_costs, 0) + EXCLUDED.total_other_costs,
        total_revenue = COALESCE(monthly_totals.total_revenue, 0) + EXCLUDED.total_revenue,
        total_expenses = COALESCE(monthly_totals.total_expenses, 0) + EXCLUDED.total_labor_costs + EXCLUDED.total_material_costs + EXCLUDED.total_other_costs,
        total_profit = COALESCE(monthly_totals.total_profit, 0) + EXCLUDED.total_revenue - (EXCLUDED.total_labor_costs + EXCLUDED.total_material_costs + EXCLUDED.total_other_costs),
        updated_at = NOW();

    RETURN NULL;
END;
$function$;

-- Drop existing triggers for monthly_totals_summary to re-create them
DROP TRIGGER IF EXISTS on_work_entry_monthly_totals_change ON public.work_entries;
DROP TRIGGER IF EXISTS on_project_expense_monthly_totals_change ON public.project_expenses;
DROP TRIGGER IF EXISTS on_project_invoice_monthly_totals_change ON public.project_invoices;

-- Re-create triggers for INSERT, UPDATE, DELETE on work_entries
CREATE TRIGGER on_work_entry_monthly_totals_change
AFTER INSERT OR UPDATE OR DELETE ON public.work_entries
FOR EACH ROW EXECUTE FUNCTION public.update_monthly_totals_summary();

-- Re-create triggers for INSERT, UPDATE, DELETE on project_expenses
CREATE TRIGGER on_project_expense_monthly_totals_change
AFTER INSERT OR UPDATE OR DELETE ON public.project_expenses
FOR EACH ROW EXECUTE FUNCTION public.update_monthly_totals_summary();

-- Re-create triggers for INSERT, UPDATE OR DELETE on project_invoices
CREATE TRIGGER on_project_invoice_monthly_totals_change
AFTER INSERT OR UPDATE OR DELETE ON public.project_invoices
FOR EACH ROW EXECUTE FUNCTION public.update_monthly_totals_summary();