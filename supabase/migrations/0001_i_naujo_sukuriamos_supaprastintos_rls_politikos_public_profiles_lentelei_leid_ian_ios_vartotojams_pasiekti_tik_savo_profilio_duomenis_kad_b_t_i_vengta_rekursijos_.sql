-- Politika SELECT operacijoms: leidžia vartotojui matyti tik savo profilį
CREATE POLICY "Allow authenticated users to read their own profile"
ON public.profiles FOR SELECT
TO authenticated
USING (auth.uid() = id);

-- Politika INSERT operacijoms: leidžia vartotojui įterpti savo profilį (naudojama handle_new_user)
CREATE POLICY "Allow authenticated users to insert their own profile"
ON public.profiles FOR INSERT
TO authenticated
WITH CHECK (auth.uid() = id);

-- Politika UPDATE operacijoms: leidžia vartotojui atnaujinti tik savo profilį
CREATE POLICY "Allow authenticated users to update their own profile"
ON public.profiles FOR UPDATE
TO authenticated
USING (auth.uid() = id)
WITH CHECK (auth.uid() = id);

-- Politika DELETE operacijoms: leidžia vartotojui ištrinti tik savo profilį
CREATE POLICY "Allow authenticated users to delete their own profile"
ON public.profiles FOR DELETE
TO authenticated
USING (auth.uid() = id);