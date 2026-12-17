-- Registro anticipado desde la web (coco.mannlex21.dev/registro): negocios y repartidores que quieren
-- entrar antes del lanzamiento. No crea cuentas. La web escribe con la clave anon (solo INSERT);
-- se consultan en el panel de Supabase.
CREATE TABLE IF NOT EXISTS public.pre_registrations (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  kind text NOT NULL CHECK (kind IN ('business', 'driver')),
  name text NOT NULL CHECK (char_length(name) BETWEEN 1 AND 100),
  phone text NOT NULL CHECK (phone ~ '^[0-9]{10}$'),
  city text NOT NULL CHECK (char_length(city) BETWEEN 1 AND 100),
  locality text CHECK (char_length(locality) <= 100),
  email text CHECK (char_length(email) <= 254),
  business_name text CHECK (char_length(business_name) <= 100),
  offer text CHECK (char_length(offer) <= 200),
  vehicle text CHECK (vehicle IN ('motorcycle', 'bicycle', 'car', 'pickup', 'truck')),
  comments text CHECK (char_length(comments) <= 500),
  status text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'contacted', 'discarded')),
  created_at timestamptz NOT NULL DEFAULT now(),
  CHECK (kind <> 'business' OR business_name IS NOT NULL),
  CHECK (kind <> 'driver' OR vehicle IS NOT NULL)
);

-- Un registro por teléfono y tipo (frena duplicados y spam).
CREATE UNIQUE INDEX IF NOT EXISTS pre_registrations_phone_uq ON public.pre_registrations (phone, kind);

ALTER TABLE public.pre_registrations ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON public.pre_registrations FROM PUBLIC, anon, authenticated;
GRANT INSERT ON public.pre_registrations TO anon;

DROP POLICY IF EXISTS "web puede registrar interesados" ON public.pre_registrations;
CREATE POLICY "web puede registrar interesados" ON public.pre_registrations
  FOR INSERT TO anon
  WITH CHECK (status = 'pending');
