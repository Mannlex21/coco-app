-- "Me gusta" de negocios: cada cliente guarda los que le gustan. Solo el dueño de la fila la lee y
-- la escribe (RLS); los negocios no ven quién les dio Me gusta.
CREATE TABLE IF NOT EXISTS public.business_favorites (
  user_id     uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  business_id uuid NOT NULL REFERENCES public.businesses(id) ON DELETE CASCADE,
  created_at  timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (user_id, business_id)
);
CREATE INDEX IF NOT EXISTS business_favorites_business_idx ON public.business_favorites (business_id);

ALTER TABLE public.business_favorites ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS business_favorites_own ON public.business_favorites;
CREATE POLICY business_favorites_own ON public.business_favorites FOR ALL TO authenticated
  USING (user_id = auth.uid()) WITH CHECK (user_id = auth.uid());

NOTIFY pgrst, 'reload schema';
