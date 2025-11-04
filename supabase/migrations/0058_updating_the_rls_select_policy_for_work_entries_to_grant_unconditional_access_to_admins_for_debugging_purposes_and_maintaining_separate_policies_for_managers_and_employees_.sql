-- Drop the existing comprehensive policy to avoid conflicts
DROP POLICY IF EXISTS "Admins can view all work entries, managers and employees can view relevant" ON public.work_entries;

-- Create a new, simplified policy for admins, granting unconditional SELECT access
CREATE POLICY "Admins can view all work entries - DEBUG" ON public.work_entries
FOR SELECT TO authenticated USING (get_my_role() = 'admin'::text);

-- Create a new policy for managers and employees (same as before)
CREATE POLICY "Managers and employees can view relevant work entries" ON public.work_entries
FOR SELECT TO authenticated USING (
  (get_my_role() = 'manager'::text AND (
    (project_id IN ( SELECT projects.id FROM projects WHERE (projects.company_id = get_my_company_id())))
    OR
    ((project_id IS NULL) AND (user_id IN ( SELECT profiles.id FROM profiles WHERE (profiles.company_id = get_my_company_id()))))
  ))
  OR
  (auth.uid() = user_id)
);