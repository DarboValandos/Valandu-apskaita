ALTER TABLE public.companies
ADD CONSTRAINT fk_added_by_profile
FOREIGN KEY (added_by_user_id)
REFERENCES public.profiles(id)
ON DELETE SET NULL;