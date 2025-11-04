CREATE OR REPLACE FUNCTION public.handle_project_invoice_change()
RETURNS TRIGGER
LANGUAGE PLPGSQL
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
    project_id_to_update UUID;
    old_revenue NUMERIC := 0;
    new_revenue NUMERIC := 0;
BEGIN
    IF TG_OP = 'INSERT' THEN
        project_id_to_update := NEW.project_id;
        new_revenue := NEW.amount;
    ELSIF TG_OP = 'UPDATE' THEN
        project_id_to_update := NEW.project_id;
        old_revenue := OLD.amount;
        new_revenue := NEW.amount;

        -- Handle case where project_id changes (move revenue between projects)
        IF OLD.project_id IS DISTINCT FROM NEW.project_id THEN
            -- Subtract from old project
            IF OLD.project_id IS NOT NULL THEN
                UPDATE public.projects
                SET revenue = COALESCE(revenue, 0) - old_revenue
                WHERE id = OLD.project_id;
            END IF;
            -- Add to new project (will be handled by the main UPDATE below)
        END IF;

    ELSIF TG_OP = 'DELETE' THEN
        project_id_to_update := OLD.project_id;
        old_revenue := OLD.amount;
    END IF;

    -- Update the project's aggregate fields
    IF project_id_to_update IS NOT NULL THEN
        UPDATE public.projects
        SET revenue = COALESCE(revenue, 0) - old_revenue + new_revenue
        WHERE id = project_id_to_update;
    END IF;

    RETURN NULL; -- Trigger functions must return NULL for AFTER triggers
END;
$$;

-- Drop existing triggers if they exist to avoid conflicts
DROP TRIGGER IF EXISTS on_project_invoice_change ON public.project_invoices;

-- Create triggers for INSERT, UPDATE, DELETE on project_invoices
CREATE TRIGGER on_project_invoice_change
AFTER INSERT OR UPDATE OR DELETE ON public.project_invoices
FOR EACH ROW EXECUTE FUNCTION public.handle_project_invoice_change();