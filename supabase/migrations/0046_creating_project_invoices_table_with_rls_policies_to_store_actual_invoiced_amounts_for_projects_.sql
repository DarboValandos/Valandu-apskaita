CREATE TABLE public.project_invoices (
  id UUID DEFAULT gen_random_uuid() PRIMARY KEY,
  project_id UUID REFERENCES public.projects(id) ON DELETE CASCADE NOT NULL,
  invoice_date DATE NOT NULL,
  amount NUMERIC NOT NULL CHECK (amount > 0),
  created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
  created_by_user_id UUID REFERENCES auth.users(id) ON DELETE SET NULL
);

ALTER TABLE public.project_invoices ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Allow project managers and admins to view project invoices" ON public.project_invoices
FOR SELECT TO authenticated
USING (
  (project_id IN (SELECT id FROM public.projects WHERE company_id = get_my_company_id()))
  OR (get_my_role() = 'admin')
);

CREATE POLICY "Allow project managers and admins to insert project invoices" ON public.project_invoices
FOR INSERT TO authenticated
WITH CHECK (
  (project_id IN (SELECT id FROM public.projects WHERE company_id = get_my_company_id()))
  OR (get_my_role() = 'admin')
);

CREATE POLICY "Allow project managers and admins to update project invoices" ON public.project_invoices
FOR UPDATE TO authenticated
USING (
  (project_id IN (SELECT id FROM public.projects WHERE company_id = get_my_company_id()))
  OR (get_my_role() = 'admin')
)
WITH CHECK (
  (project_id IN (SELECT id FROM public.projects WHERE company_id = get_my_company_id()))
  OR (get_my_role() = 'admin')
);

CREATE POLICY "Allow project managers and admins to delete project invoices" ON public.project_invoices
FOR DELETE TO authenticated
USING (
  (project_id IN (SELECT id FROM public.projects WHERE company_id = get_my_company_id()))
  OR (get_my_role() = 'admin')
);