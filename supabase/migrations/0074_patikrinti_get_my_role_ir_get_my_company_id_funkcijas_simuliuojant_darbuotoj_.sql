SET role authenticated;
SET jwt.claims.uid = 'c5c07b8c-cf26-4adc-a557-3476548af9ac'; -- Probleminio darbuotojo user ID

SELECT public.get_my_role() AS employee_role;
SELECT public.get_my_company_id() AS employee_company_id;

RESET role;