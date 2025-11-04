-- Pakeiskite 'YOUR_LOGGED_IN_USER_ID' į prisijungusio vartotojo ID
-- Pakeiskite 'YOUR_LOGGED_IN_USER_ROLE' į prisijungusio vartotojo rolę (pvz., 'admin', 'manager', 'employee')
-- Pakeiskite 'YOUR_LOGGED_IN_USER_COMPANY_ID' į prisijungusio vartotojo company_id (jei yra)

SET role authenticated;
SET jwt.claims.uid = 'YOUR_LOGGED_IN_USER_ID';
-- Jei esate administratorius ir peržiūrite konkrečią įmonę, nustatykite ir šį:
-- SELECT public.set_config('app.admin_viewing_company_id', 'ADMIN_VIEWING_COMPANY_ID_HERE');

SELECT public.get_my_role();
SELECT public.get_my_company_id();