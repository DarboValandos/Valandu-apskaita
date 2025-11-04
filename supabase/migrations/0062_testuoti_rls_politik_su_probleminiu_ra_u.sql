-- Pakeiskite 'YOUR_LOGGED_IN_USER_ID' į prisijungusio vartotojo ID
-- Pakeiskite 'YOUR_LOGGED_IN_USER_ROLE' į prisijungusio vartotojo rolę (pvz., 'admin', 'manager', 'employee')
-- Pakeiskite 'YOUR_LOGGED_IN_USER_COMPANY_ID' į prisijungusio vartotojo company_id (jei yra)

SET role authenticated;
SET jwt.claims.uid = 'YOUR_LOGGED_IN_USER_ID';
-- Jei esate administratorius ir peržiūrite konkrečią įmonę, nustatykite ir šį:
-- SELECT public.set_config('app.admin_viewing_company_id', 'ADMIN_VIEWING_COMPANY_ID_HERE');

-- Bandykite atlikti užklausą, kuri sukelia klaidą
SELECT id FROM public.work_entries WHERE user_id = 'b2b8073b-64aa-4ae3-b2b5-28aae11645d2' AND date = '2025-03-03';

-- Atstatyti rolę po testavimo
RESET role;