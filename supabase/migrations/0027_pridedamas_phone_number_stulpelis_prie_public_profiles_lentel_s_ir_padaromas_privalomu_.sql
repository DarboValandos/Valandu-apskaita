ALTER TABLE public.profiles
ADD COLUMN phone_number TEXT NOT NULL DEFAULT '';

-- Atnaujiname esamus profilius, kad turėtų numatytąją telefono numerio reikšmę, jei laukas buvo pridėtas be DEFAULT
UPDATE public.profiles
SET phone_number = 'Nenurodyta'
WHERE phone_number IS NULL OR phone_number = '';

-- Pakeičiame DEFAULT reikšmę į NULL, jei norime, kad nauji įrašai be nurodyto numerio būtų NULL
-- ALTER TABLE public.profiles ALTER COLUMN phone_number DROP DEFAULT;
-- ALTER TABLE public.profiles ALTER COLUMN phone_number SET NOT NULL; -- Jei norime, kad būtų NOT NULL be DEFAULT

-- Jei norite, kad laukas būtų NOT NULL ir be DEFAULT, bet su esamais duomenimis,
-- pirmiausia reikia užtikrinti, kad visi esami įrašai turėtų reikšmę.
-- Kadangi jau nustatėme DEFAULT '', paliksime taip.