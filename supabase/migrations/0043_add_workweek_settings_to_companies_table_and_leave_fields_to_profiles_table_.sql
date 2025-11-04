-- Add workweek_type, daily_hours_norm, and annual_leave_days_norm to public.companies
ALTER TABLE public.companies
ADD COLUMN workweek_type INTEGER NOT NULL DEFAULT 5,
ADD COLUMN daily_hours_norm NUMERIC NOT NULL DEFAULT 8,
ADD COLUMN annual_leave_days_norm INTEGER NOT NULL DEFAULT 20;

-- Add annual_leave_days, remaining_leave_days, and individual_weekly_hours_norm to public.profiles
ALTER TABLE public.profiles
ADD COLUMN annual_leave_days INTEGER NOT NULL DEFAULT 20,
ADD COLUMN remaining_leave_days INTEGER NOT NULL DEFAULT 20,
ADD COLUMN individual_weekly_hours_norm NUMERIC;

-- Update existing profiles to have default leave days based on company's default workweek_type
UPDATE public.profiles p
SET
  annual_leave_days = CASE c.workweek_type
                        WHEN 6 THEN 24
                        ELSE 20
                      END,
  remaining_leave_days = CASE c.workweek_type
                           WHEN 6 THEN 24
                           ELSE 20
                         END
FROM public.companies c
WHERE p.company_id = c.id;

-- Ensure handle_new_user function also sets default leave days for new users
-- (This will be handled in a separate migration if the function needs modification)