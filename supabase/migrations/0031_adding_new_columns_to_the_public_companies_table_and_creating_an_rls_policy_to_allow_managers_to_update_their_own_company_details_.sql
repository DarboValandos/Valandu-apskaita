-- Add new columns to the companies table
ALTER TABLE public.companies
ADD COLUMN address TEXT,
ADD COLUMN vat_code TEXT,
ADD COLUMN company_code TEXT,
ADD COLUMN bank_account TEXT,
ADD COLUMN bank_name TEXT;

-- Create RLS policy for managers to update their own company details
CREATE POLICY "Managers can update their own company details" ON public.companies
FOR UPDATE TO authenticated
USING (id = (SELECT company_id FROM public.profiles WHERE id = auth.uid() AND role = 'manager'))
WITH CHECK (id = (SELECT company_id FROM public.profiles WHERE id = auth.uid() AND role = 'manager'));