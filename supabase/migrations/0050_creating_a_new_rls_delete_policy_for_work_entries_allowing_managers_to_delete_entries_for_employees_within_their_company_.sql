CREATE POLICY "Managers can delete work entries for their company's employees" ON public.work_entries
FOR DELETE TO authenticated
USING (user_id IN (SELECT id FROM public.profiles WHERE company_id = get_my_company_id()));