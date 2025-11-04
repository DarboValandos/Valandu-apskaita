SET role authenticated;
SET jwt.claims.uid = '009947e4-dbe5-44a8-a891-1563c6a63a76'; -- Mindaugo user ID

-- Bandykite atlikti užklausą, kuri sukelia klaidą
SELECT id FROM public.work_entries WHERE user_id = 'c5c07b8c-cf26-4adc-a557-3476548af9ac' AND date = '2025-04-01';

RESET role;