DROP POLICY IF EXISTS "Managers can view company work entries" ON public.work_entries;

CREATE POLICY "Managers can view company work entries" ON public.work_entries
FOR SELECT TO authenticated
USING (
    (public.get_my_role() = 'manager') AND
    (
        (project_id IN (SELECT id FROM public.projects WHERE company_id = public.get_my_company_id()))
        OR
        (project_id IS NULL AND user_id IN (SELECT id FROM public.profiles WHERE company_id = public.get_my_company_id()))
    )
);