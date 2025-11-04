CREATE POLICY "Managers can insert work entries for their company's employees" ON public.work_entries
FOR INSERT TO authenticated
WITH CHECK (user_id IN (SELECT id FROM public.profiles WHERE company_id = get_my_company_id()));