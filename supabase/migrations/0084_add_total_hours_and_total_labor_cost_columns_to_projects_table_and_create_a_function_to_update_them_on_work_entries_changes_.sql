-- Add total_hours and total_labor_cost columns to projects table
ALTER TABLE public.projects
ADD COLUMN total_hours NUMERIC DEFAULT 0,
ADD COLUMN total_labor_cost NUMERIC DEFAULT 0;

-- Create a function to get the hourly rate for a user at a specific date
CREATE OR REPLACE FUNCTION public.get_hourly_rate_for_user_at_date(p_user_id UUID, p_date DATE)
RETURNS NUMERIC
LANGUAGE plpgsql
STABLE SECURITY DEFINER
SET search_path TO ''
AS $$
DECLARE
    v_hourly_rate NUMERIC;
BEGIN
    SELECT hourly_rate
    INTO v_hourly_rate
    FROM public.employee_salaries
    WHERE user_id = p_user_id AND effective_date <= p_date
    ORDER BY effective_date DESC, created_at DESC -- Use created_at for tie-breaking
    LIMIT 1;

    RETURN COALESCE(v_hourly_rate, 0);
END;
$$;

-- Create a function to handle work_entries changes and update project aggregates
CREATE OR REPLACE FUNCTION public.handle_project_work_entry_update()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO ''
AS $$
DECLARE
    project_id_to_update UUID;
    old_hours NUMERIC := 0;
    old_labor_cost NUMERIC := 0;
    new_hours NUMERIC := 0;
    new_labor_cost NUMERIC := 0;
    hourly_rate NUMERIC;
BEGIN
    -- Determine which project to update based on the operation
    IF TG_OP = 'INSERT' THEN
        project_id_to_update := NEW.project_id;
        new_hours := COALESCE(NEW.hours, 0);
        IF NEW.entry_type = 'hours' AND new_hours > 0 THEN
            hourly_rate := public.get_hourly_rate_for_user_at_date(NEW.user_id, NEW.date);
            new_labor_cost := new_hours * hourly_rate;
        END IF;
    ELSIF TG_OP = 'UPDATE' THEN
        project_id_to_update := NEW.project_id;
        
        -- Calculate old values to subtract
        old_hours := COALESCE(OLD.hours, 0);
        IF OLD.entry_type = 'hours' AND old_hours > 0 THEN
            hourly_rate := public.get_hourly_rate_for_user_at_date(OLD.user_id, OLD.date);
            old_labor_cost := old_hours * hourly_rate;
        END IF;

        -- Calculate new values to add
        new_hours := COALESCE(NEW.hours, 0);
        IF NEW.entry_type = 'hours' AND new_hours > 0 THEN
            hourly_rate := public.get_hourly_rate_for_user_at_date(NEW.user_id, NEW.date);
            new_labor_cost := new_hours * hourly_rate;
        END IF;

        -- Handle case where project_id changes (move hours/cost between projects)
        IF OLD.project_id IS DISTINCT FROM NEW.project_id THEN
            -- Subtract from old project
            IF OLD.project_id IS NOT NULL THEN
                UPDATE public.projects
                SET
                    total_hours = COALESCE(total_hours, 0) - old_hours,
                    total_labor_cost = COALESCE(total_labor_cost, 0) - old_labor_cost
                WHERE id = OLD.project_id;
            END IF;
            -- Add to new project (will be handled by the main UPDATE below)
        END IF;

    ELSIF TG_OP = 'DELETE' THEN
        project_id_to_update := OLD.project_id;
        old_hours := COALESCE(OLD.hours, 0);
        IF OLD.entry_type = 'hours' AND old_hours > 0 THEN
            hourly_rate := public.get_hourly_rate_for_user_at_date(OLD.user_id, OLD.date);
            old_labor_cost := old_hours * hourly_rate;
        END IF;
    END IF;

    -- Update the project's aggregate fields
    IF project_id_to_update IS NOT NULL THEN
        UPDATE public.projects
        SET
            total_hours = COALESCE(total_hours, 0) - old_hours + new_hours,
            total_labor_cost = COALESCE(total_labor_cost, 0) - old_labor_cost + new_labor_cost
        WHERE id = project_id_to_update;
    END IF;

    RETURN NULL; -- Trigger functions must return NULL for AFTER triggers
END;
$$;

-- Create a trigger to call the function on work_entries changes
DROP TRIGGER IF EXISTS on_work_entry_change ON public.work_entries;
CREATE TRIGGER on_work_entry_change
AFTER INSERT OR UPDATE OR DELETE ON public.work_entries
FOR EACH ROW EXECUTE FUNCTION public.handle_project_work_entry_update();