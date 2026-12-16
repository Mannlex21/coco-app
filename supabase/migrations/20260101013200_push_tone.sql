-- Tono de avisos elegido en cada telefono. NULL = app sin esta opcion: se usan los canales de siempre.

ALTER TABLE public.push_tokens ADD COLUMN IF NOT EXISTS tone text
  CHECK (tone IS NULL OR tone ~ '^(negocio|repartidor)_[0-9]_[a-z]{1,20}$');

CREATE OR REPLACE FUNCTION public.set_push_tone(p_token text, p_tone text) RETURNS void
  LANGUAGE sql SECURITY DEFINER SET search_path = ''
  AS $$
  UPDATE public.push_tokens SET tone = p_tone WHERE token = p_token AND user_id = auth.uid()
$$;
REVOKE ALL ON FUNCTION public.set_push_tone(text, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.set_push_tone(text, text) TO authenticated;
