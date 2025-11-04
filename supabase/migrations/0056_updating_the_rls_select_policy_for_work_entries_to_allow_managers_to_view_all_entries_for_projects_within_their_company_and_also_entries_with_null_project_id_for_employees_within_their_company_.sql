DROP POLICY IF EXISTS "Managers can view work entries for their company's projects" ON public.work_entries;

CREATE POLICY "Managers can view work entries for their company's projects" ON public.work_entries
FOR SELECT TO authenticated USING (
  (project_id IN ( SELECT projects.id FROM projects WHERE (projects.company_id = get_my_company_id())))
  OR
  (project_id IS NULL AND user_id IN ( SELECT profiles.id FROM profiles WHERE (profiles.company_id = get_my_company_id())))
);