-- Revisión de mandados, administración y catálogo (24-Dic-2026). Sirve con las apps ya publicadas.

-- ---------- Catálogo: la sección también tiene que ser del negocio ----------
-- Solo se miraba el producto: cualquier negocio podía meter el suyo en el menú de otro.
ALTER POLICY "product_sections_write" ON public.product_sections
  WITH CHECK (EXISTS (
    SELECT 1 FROM public.products p
    JOIN public.sections s ON s.business_id = p.business_id
    WHERE p.id = product_sections.product_id AND s.id = product_sections.section_id
      AND public.has_business_permission(p.business_id, 'catalog_edit')));

-- El precio de un extra pide «Cambiar precios», como el de productos y variantes (la app ya lo oculta).
CREATE OR REPLACE FUNCTION public.modifier_options_guard_price() RETURNS trigger
  LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
  AS $$
BEGIN
  IF coalesce(NEW.extra_price, 0) <> coalesce(OLD.extra_price, 0) AND auth.uid() IS NOT NULL
     AND NOT public.has_business_permission(NEW.business_id, 'prices_edit') THEN
    RAISE EXCEPTION 'No tienes permiso para cambiar precios';
  END IF;
  RETURN NEW;
END $$;
REVOKE ALL ON FUNCTION public.modifier_options_guard_price() FROM public, anon, authenticated;
DROP TRIGGER IF EXISTS modifier_options_guard_price ON public.modifier_options;
CREATE TRIGGER modifier_options_guard_price BEFORE UPDATE OF extra_price ON public.modifier_options
  FOR EACH ROW EXECUTE FUNCTION public.modifier_options_guard_price();

-- ---------- Montos: «NaN» pasaba las comparaciones de mínimo y contagiaba las comisiones ----------
ALTER TABLE public.orders ADD CONSTRAINT orders_amounts_are_numbers
  CHECK (subtotal <> 'NaN' AND delivery_cost <> 'NaN' AND total <> 'NaN');
ALTER TABLE public.order_counteroffers ADD CONSTRAINT order_counteroffers_amount_is_number CHECK (amount <> 'NaN');

-- ---------- Mandado soltado: vuelve a tener tiempo para que otro lo tome ----------
-- Conservaba el vencimiento de cuando se pidió y se cancelaba en el siguiente minuto.
CREATE OR REPLACE FUNCTION public.orders_errand_reopen() RETURNS trigger
  LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
  AS $$
BEGIN
  NEW.expires_at := greatest(NEW.expires_at,
    now() + make_interval(mins => public.platform_setting('errand_open_minutes')::int));
  RETURN NEW;
END $$;
REVOKE ALL ON FUNCTION public.orders_errand_reopen() FROM public, anon, authenticated;
DROP TRIGGER IF EXISTS orders_zz_errand_reopen ON public.orders;
CREATE TRIGGER orders_zz_errand_reopen BEFORE UPDATE OF status ON public.orders
  FOR EACH ROW WHEN (NEW.kind = 'errand' AND NEW.status = 'accepted' AND OLD.status IN ('assigned', 'in_transit'))
  EXECUTE FUNCTION public.orders_errand_reopen();

-- ---------- Ingresos: los días son los de México, no los de UTC ----------
-- Lo entregado después de las 6 de la tarde caía en el día (o el mes) siguiente.
DO $do$
DECLARE
  f text;
  src text;
  out text;
BEGIN
  FOREACH f IN ARRAY ARRAY['public.app_admin_revenue(date, date)', 'public.admin_service_revenue(date, date)'] LOOP
    src := pg_get_functiondef(f::regprocedure);
    out := regexp_replace(src, 'coalesce\(((o\.)?delivered_at), ((o\.)?updated_at)\)::date',
      '(coalesce(\1, \3) AT TIME ZONE ''America/Mexico_City'')::date', 'g');
    IF out = src THEN RAISE EXCEPTION 'No se pudo actualizar %', f; END IF;
    EXECUTE out;
  END LOOP;
END $do$;
