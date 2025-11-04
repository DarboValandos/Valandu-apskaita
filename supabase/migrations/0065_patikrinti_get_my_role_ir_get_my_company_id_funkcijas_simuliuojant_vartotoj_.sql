-- Pakeiskite 'YOUR_LOGGED_IN_USER_ID' į realų prisijungusio vartotojo ID
-- Pakeiskite 'YOUR_LOGGED_IN_USER_ROLE' į realią prisijungusio vartotojo rolę
-- Pakeiskite 'YOUR_LOGGED_IN_USER_COMPANY_ID' į realų prisijungusio vartotojo company_id (jei yra)

SET role authenticated;
SET jwt.claims.uid = 'YOUR_LOGGED_IN_USER_ID';
-- Jei esate administratorius ir peržiūrite konkrečią įmonę, atkomentuokite ir pakeiskite šį:
-- SELECT public.set_config('app.admin_viewing_company_id', 'ADMIN_VIEWING_COMPANY_ID_HERE');

SELECT public.get_my_role() AS current_user_role;
SELECT public.get_my_company_id() AS current_user_company_id;

-- Atstatyti rolę po testavimo
RESET role;