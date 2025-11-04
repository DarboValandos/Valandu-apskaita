DROP POLICY IF EXISTS "Employees can view their own work entries" ON public.work_entries;

CREATE POLICY "Employees can view their own work entries" ON public.work_entries
FOR SELECT TO authenticated
USING (auth.uid() = user_id);