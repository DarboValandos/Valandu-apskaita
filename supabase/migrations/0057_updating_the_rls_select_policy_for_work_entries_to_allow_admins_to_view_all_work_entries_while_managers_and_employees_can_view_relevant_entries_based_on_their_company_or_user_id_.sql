-- Drop the existing policy to avoid conflicts
DROP POLICY IF EXISTS "Managers can view work entries for their company's projects" ON public.work_entries;

-- Create a new, more comprehensive policy
CREATE POLICY "Admins can view all work entries, managers and employees can view relevant" ON public.work_entries
FOR SELECT TO authenticated USING (
  (get_my_role() = 'admin'::text) -- Admins can see all work entries
  OR
  (
    (get_my_role() = 'manager'::text) -- Managers see entries in their company
    AND
    (
      (project_id IN ( SELECT projects.id FROM projects WHERE (projects.company_id = get_my_company_id())))
      OR
      ((project_id IS NULL) AND (user_id IN ( SELECT profiles.id FROM profiles WHERE (profiles.company_id = get_my_company_id()))))
    )
  )
  OR
  (auth.uid() = user_id) -- Employees see their own entries
);