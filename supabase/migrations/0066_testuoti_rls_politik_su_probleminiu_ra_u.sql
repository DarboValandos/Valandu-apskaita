-- Pakeiskite 'YOUR_LOGGED_IN_USER_ID' į realų prisijungusio vartotojo ID
-- Pakeiskite 'YOUR_LOGGED_IN_USER_ROLE' į realią prisijungusio vartotojo rolę
-- Pakeiskite 'YOUR_LOGGED_IN_USER_COMPANY_ID' į realų prisijungusio vartotojo company_id (jei yra)

SET role authenticated;
SET jwt.claims.uid = 'YOUR_LOGGED_IN_USER_ID';
-- Jei esate administratorius ir peržiūrite konkrečią įmonę, atkomentuokite ir pakeiskite šį:
-- SELECT public.set_config('app.admin_viewing_company_id', 'ADMIN_VIEWING_COMPANY_ID_HERE');

-- Bandykite atlikti užklausą, kuri sukelia klaidą
SELECT id FROM public.work_entries WHERE user_id = 'c5c07b8c-cf26-4adc-a557-3476548af9ac' AND date = '2025-04-01';

-- Atstatyti rolę po testavimo
RESET role;