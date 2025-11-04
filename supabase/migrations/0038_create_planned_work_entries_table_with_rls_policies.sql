-- Create planned_work_entries table
CREATE TABLE public.planned_work_entries (
  id UUID DEFAULT gen_random_uuid() PRIMARY KEY,
  user_id UUID REFERENCES public.profiles(id) ON DELETE CASCADE,
  company_id UUID REFERENCES public.companies(id) ON DELETE CASCADE,
  project_id UUID REFERENCES public.projects(id) ON DELETE SET NULL,
  date DATE NOT NULL,
  hours NUMERIC(4, 1), -- Max 999.9 hours
  entry_type TEXT NOT NULL DEFAULT 'hours', -- 'hours', 'leave', 'absence', 'no_show'
  description TEXT,
  created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
  updated_at TIMESTAMP WITH TIME ZONE DEFAULT NOW()
);

-- Enable RLS (REQUIRED)
ALTER TABLE public.planned_work_entries ENABLE ROW LEVEL SECURITY;

-- Policy for Managers: Can manage planned entries for their company's employees
CREATE POLICY "Managers can manage planned entries in their company" ON public.planned_work_entries
FOR ALL TO authenticated
USING (
  (auth.uid() IN (SELECT p.id FROM public.profiles p WHERE p.role = 'manager' AND p.company_id = planned_work_entries.company_id))
  AND
  (planned_work_entries.company_id = (SELECT p.company_id FROM public.profiles p WHERE p.id = auth.uid()))
)
WITH CHECK (
  (auth.uid() IN (SELECT p.id FROM public.profiles p WHERE p.role = 'manager' AND p.company_id = planned_work_entries.company_id))
  AND
  (planned_work_entries.company_id = (SELECT p.company_id FROM public.profiles p WHERE p.id = auth.uid()))
);

-- Policy for Admins: Can manage all planned entries
CREATE POLICY "Admins can manage all planned entries" ON public.planned_work_entries
FOR ALL TO authenticated
USING (
  (SELECT p.role FROM public.profiles p WHERE p.id = auth.uid()) = 'admin'
)
WITH CHECK (
  (SELECT p.role FROM public.profiles p WHERE p.id = auth.uid()) = 'admin'
);

-- Policy for Employees: Can view their own planned entries
CREATE POLICY "Employees can view their own planned entries" ON public.planned_work_entries
FOR SELECT TO authenticated
USING (auth.uid() = user_id);

-- Index for faster queries
CREATE INDEX planned_work_entries_user_date_idx ON public.planned_work_entries (user_id, date);
CREATE INDEX planned_work_entries_company_date_idx ON public.planned_work_entries (company_id, date);