CREATE POLICY "Allow public read of company names and IDs" ON public.companies
FOR SELECT USING (true);