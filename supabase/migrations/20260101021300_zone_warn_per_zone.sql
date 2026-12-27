-- Distancia de aviso propia de cada zona de origen (Tepic es más grande que Tuxpan). NULL = usa platform_settings.zone_warn_km.
-- Reversible: DROP FUNCTION public.app_admin_zone_warnings(), public.app_admin_set_zone_warn(text, numeric);
--             ALTER TABLE public.mx_zones DROP COLUMN zone_warn_km;
ALTER TABLE public.mx_zones ADD COLUMN IF NOT EXISTS zone_warn_km integer;
ALTER TABLE public.mx_zones DROP CONSTRAINT IF EXISTS mx_zones_warn_km_range;
ALTER TABLE public.mx_zones ADD CONSTRAINT mx_zones_warn_km_range CHECK (zone_warn_km BETWEEN 0 AND 500);

UPDATE public.platform_settings
SET description = 'Distancia general; cada zona puede tener la suya en Más → Aviso de zona lejana (0 = sin aviso)'
WHERE key = 'zone_warn_km';

-- Zonas desde las que se mide: donde hay un negocio o vive un repartidor, más las que ya tienen distancia propia.
CREATE OR REPLACE FUNCTION public.app_admin_zone_warnings()
  RETURNS TABLE (zone_key text, warn_km integer)
  LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = ''
  AS $$
BEGIN
  PERFORM public.assert_admin();
  RETURN QUERY
  SELECT z.key, z.zone_warn_km FROM public.mx_zones z
  WHERE z.zone_warn_km IS NOT NULL OR z.key IN (
    SELECT b.municipality_key FROM public.businesses b
    UNION SELECT a.municipality_key FROM public.user_addresses a
      JOIN public.user_roles r ON r.user_id = a.user_id AND r.role = 'driver')
  ORDER BY z.key;
END $$;
REVOKE ALL ON FUNCTION public.app_admin_zone_warnings() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.app_admin_zone_warnings() TO authenticated;

-- p_km NULL quita la distancia propia.
CREATE OR REPLACE FUNCTION public.app_admin_set_zone_warn(p_key text, p_km numeric DEFAULT NULL) RETURNS void
  LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
  AS $$
DECLARE
  old_km integer;
BEGIN
  PERFORM public.assert_admin();
  IF p_km IS NOT NULL AND (p_km < 0 OR p_km > 500 OR p_km <> trunc(p_km)) THEN
    RAISE EXCEPTION 'La distancia debe ser de 0 a 500 kilómetros';
  END IF;
  SELECT z.zone_warn_km INTO old_km FROM public.mx_zones z WHERE z.key = p_key FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Zona no válida';
  END IF;
  UPDATE public.mx_zones SET zone_warn_km = p_km WHERE key = p_key;
  PERFORM public.admin_log('zone_warn', 'zone', p_key, jsonb_build_object('from', old_km, 'to', p_km));
END $$;
REVOKE ALL ON FUNCTION public.app_admin_set_zone_warn(text, numeric) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.app_admin_set_zone_warn(text, numeric) TO authenticated;
