CREATE POLICY "Managers can view work entries for their company's projects" ON public.work_entries
FOR SELECT TO authenticated
USING (project_id IN (SELECT id FROM public.projects WHERE company_id = get_my_company_id()));