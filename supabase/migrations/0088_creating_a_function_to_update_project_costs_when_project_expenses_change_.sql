CREATE OR REPLACE FUNCTION public.handle_project_expense_change()
RETURNS TRIGGER
LANGUAGE PLPGSQL
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
    project_id_to_update UUID;
    old_material_cost NUMERIC := 0;
    old_other_cost NUMERIC := 0;
    new_material_cost NUMERIC := 0;
    new_other_cost NUMERIC := 0;
BEGIN
    IF TG_OP = 'INSERT' THEN
        project_id_to_update := NEW.project_id;
        IF NEW.category = 'material' THEN
            new_material_cost := NEW.amount;
        ELSE
            new_other_cost := NEW.amount;
        END IF;
    ELSIF TG_OP = 'UPDATE' THEN
        project_id_to_update := NEW.project_id;

        -- Calculate old values to subtract
        IF OLD.category = 'material' THEN
            old_material_cost := OLD.amount;
        ELSE
            old_other_cost := OLD.amount;
        END IF;

        -- Calculate new values to add
        IF NEW.category = 'material' THEN
            new_material_cost := NEW.amount;
        ELSE
            new_other_cost := NEW.amount;
        END IF;

        -- Handle case where project_id changes (move costs between projects)
        IF OLD.project_id IS DISTINCT FROM NEW.project_id THEN
            -- Subtract from old project
            IF OLD.project_id IS NOT NULL THEN
                UPDATE public.projects
                SET
                    material_cost = COALESCE(material_cost, 0) - old_material_cost,
                    other_cost = COALESCE(other_cost, 0) - old_other_cost
                WHERE id = OLD.project_id;
            END IF;
            -- Add to new project (will be handled by the main UPDATE below)
        END IF;

    ELSIF TG_OP = 'DELETE' THEN
        project_id_to_update := OLD.project_id;
        IF OLD.category = 'material' THEN
            old_material_cost := OLD.amount;
        ELSE
            old_other_cost := OLD.amount;
        END IF;
    END IF;

    -- Update the project's aggregate fields
    IF project_id_to_update IS NOT NULL THEN
        UPDATE public.projects
        SET
            material_cost = COALESCE(material_cost, 0) - old_material_cost + new_material_cost,
            other_cost = COALESCE(other_cost, 0) - old_other_cost + new_other_cost
        WHERE id = project_id_to_update;
    END IF;

    RETURN NULL; -- Trigger functions must return NULL for AFTER triggers
END;
$$;

-- Drop existing triggers if they exist to avoid conflicts
DROP TRIGGER IF EXISTS on_project_expense_change ON public.project_expenses;

-- Create triggers for INSERT, UPDATE, DELETE on project_expenses
CREATE TRIGGER on_project_expense_change
AFTER INSERT OR UPDATE OR DELETE ON public.project_expenses
FOR EACH ROW EXECUTE FUNCTION public.handle_project_expense_change();