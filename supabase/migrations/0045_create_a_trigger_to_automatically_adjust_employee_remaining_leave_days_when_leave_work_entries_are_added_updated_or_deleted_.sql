-- Function to handle leave entry updates and adjust employee remaining_leave_days
CREATE OR REPLACE FUNCTION public.handle_leave_entry_update()
RETURNS TRIGGER
LANGUAGE PLPGSQL
SECURITY DEFINER SET search_path = ''
AS $$
BEGIN
  -- Handle INSERT operations
  IF TG_OP = 'INSERT' THEN
    IF NEW.entry_type = 'leave' THEN
      UPDATE public.profiles
      SET remaining_leave_days = GREATEST(0, remaining_leave_days - 1)
      WHERE id = NEW.user_id;
      RAISE NOTICE 'Decremented remaining_leave_days for user % due to new leave entry.', NEW.user_id;
    END IF;
    RETURN NEW;

  -- Handle UPDATE operations
  ELSIF TG_OP = 'UPDATE' THEN
    -- If entry type changed from 'leave' to something else
    IF OLD.entry_type = 'leave' AND NEW.entry_type <> 'leave' THEN
      UPDATE public.profiles
      SET remaining_leave_days = remaining_leave_days + 1
      WHERE id = OLD.user_id;
      RAISE NOTICE 'Incremented remaining_leave_days for user % as leave entry changed type.', OLD.user_id;
    -- If entry type changed to 'leave' from something else
    ELSIF OLD.entry_type <> 'leave' AND NEW.entry_type = 'leave' THEN
      UPDATE public.profiles
      SET remaining_leave_days = GREATEST(0, remaining_leave_days - 1)
      WHERE id = NEW.user_id;
      RAISE NOTICE 'Decremented remaining_leave_days for user % as entry changed to leave type.', NEW.user_id;
    END IF;
    RETURN NEW;

  -- Handle DELETE operations
  ELSIF TG_OP = 'DELETE' THEN
    IF OLD.entry_type = 'leave' THEN
      UPDATE public.profiles
      SET remaining_leave_days = remaining_leave_days + 1
      WHERE id = OLD.user_id;
      RAISE NOTICE 'Incremented remaining_leave_days for user % due to leave entry deletion.', OLD.user_id;
    END IF;
    RETURN OLD;
  END IF;
END;
$$;

-- Drop existing trigger if it exists to avoid conflicts during re-creation
DROP TRIGGER IF EXISTS on_work_entry_leave_update ON public.work_entries;

-- Create the trigger
CREATE TRIGGER on_work_entry_leave_update
AFTER INSERT OR UPDATE OR DELETE ON public.work_entries
FOR EACH ROW EXECUTE FUNCTION public.handle_leave_entry_update();