-- Add desired_profit_margin to projects table
ALTER TABLE public.projects
ADD COLUMN desired_profit_margin NUMERIC DEFAULT 0;

-- Create project_expenses table
CREATE TABLE public.project_expenses (
  id UUID DEFAULT gen_random_uuid() PRIMARY KEY,
  project_id UUID REFERENCES public.projects(id) ON DELETE CASCADE,
  date DATE NOT NULL,
  amount NUMERIC NOT NULL,
  category TEXT NOT NULL, -- e.g., 'material', 'other'
  created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW()
);

-- Enable RLS for project_expenses (REQUIRED)
ALTER TABLE public.project_expenses ENABLE ROW LEVEL SECURITY;

-- Policies for project_expenses
CREATE POLICY "Managers and Admins can view project expenses in their company" ON public.project_expenses
FOR SELECT TO authenticated USING (
  project_id IN (
    SELECT id FROM public.projects
    WHERE company_id = get_my_company_id()
  ) OR get_my_role() = 'admin'
);

CREATE POLICY "Managers and Admins can insert project expenses in their company" ON public.project_expenses
FOR INSERT TO authenticated WITH CHECK (
  project_id IN (
    SELECT id FROM public.projects
    WHERE company_id = get_my_company_id()
  ) OR get_my_role() = 'admin'
);

CREATE POLICY "Managers and Admins can update project expenses in their company" ON public.project_expenses
FOR UPDATE TO authenticated USING (
  project_id IN (
    SELECT id FROM public.projects
    WHERE company_id = get_my_company_id()
  ) OR get_my_role() = 'admin'
);

CREATE POLICY "Managers and Admins can delete project expenses in their company" ON public.project_expenses
FOR DELETE TO authenticated USING (
  project_id IN (
    SELECT id FROM public.projects
    WHERE company_id = get_my_company_id()
  ) OR get_my_role() = 'admin'
);