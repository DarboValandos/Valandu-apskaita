-- Pašalinamas esamas užsienio rakto apribojimas, nurodantis į auth.users
ALTER TABLE public.subscription_orders
DROP CONSTRAINT subscription_orders_ordered_by_user_id_fkey;

-- Pridedamas naujas užsienio rakto apribojimas, nurodantis į public.profiles(id)
ALTER TABLE public.subscription_orders
ADD CONSTRAINT subscription_orders_ordered_by_user_id_fkey
FOREIGN KEY (ordered_by_user_id) REFERENCES public.profiles(id) ON DELETE SET NULL;