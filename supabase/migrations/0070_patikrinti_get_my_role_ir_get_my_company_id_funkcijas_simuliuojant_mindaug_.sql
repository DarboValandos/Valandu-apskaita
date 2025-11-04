SET role authenticated;
SET jwt.claims.uid = '009947e4-dbe5-44a8-a891-1563c6a63a76'; -- Mindaugo user ID
-- Kadangi Mindaugas yra vadovas, jis neturi adminViewingCompanyId nustatymo.

SELECT public.get_my_role() AS mindaugas_role;
SELECT public.get_my_company_id() AS mindaugas_company_id;

RESET role;