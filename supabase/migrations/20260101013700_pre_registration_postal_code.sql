-- Código postal del registro anticipado (opcional): sirve para ver de qué zonas hay interesados.
ALTER TABLE public.pre_registrations
  ADD COLUMN IF NOT EXISTS postal_code text CHECK (postal_code ~ '^[0-9]{5}$');
