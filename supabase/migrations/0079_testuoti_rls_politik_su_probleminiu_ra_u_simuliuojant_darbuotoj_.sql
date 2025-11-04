SET role authenticated;
SET jwt.claims.uid = 'c5c07b8c-cf26-4adc-a557-3476548af9ac'; -- Probleminio darbuotojo user ID

-- Bandykite atlikti užklausą, kuri sukelia klaidą
SELECT id FROM public.work_entries WHERE user_id = 'c5c07b8c-cf26-4adc-a557-3476548af9ac' AND date = '2025-04-03';

RESET role;