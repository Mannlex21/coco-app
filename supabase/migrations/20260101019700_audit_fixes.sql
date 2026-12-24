-- Correcciones de la auditoría del 24-dic-2026. Las dos funciones parten de su definición vigente en la base.

-- ---------- El directorio del cliente sin adeudos ----------
-- La fila del negocio llega a cualquier cliente. Falta cerrar la lectura directa de la tabla: supabase/pending/.
CREATE OR REPLACE FUNCTION public.client_directory()
 RETURNS SETOF public.businesses
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
  SELECT seen.* FROM public.businesses b
  CROSS JOIN LATERAL jsonb_populate_record(b, '{"weeklyDebt": 0, "paymentDeadline": null, "lastPaymentDate": null}'::jsonb) seen
  WHERE b.status = 'active'
    AND NOT public.billing_blocked(b.id, NULL)
    AND (public.is_admin() OR public.business_serves(b.id, public.user_scope_key(auth.uid())))
    AND b.id IN (SELECT public.business_ids_with_catalog())
  ORDER BY b."isOpen" DESC,
    (SELECT count(*) FROM public.orders o
     WHERE o.business_id = b.id AND o.status = 'delivered' AND o.created_at > now() - interval '30 days') DESC,
    b.name
$function$;

-- ---------- Extras: cada uno se valida en su grupo ----------
-- La misma opción puede estar en varios grupos; antes, elegirla una vez contaba en todos.
CREATE OR REPLACE FUNCTION public.order_items_price()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
DECLARE
  ord record;
  prod record;
  opt record;
  grp record;
  m jsonb;
  mods jsonb := '[]'::jsonb;
  picked integer;
  v_price numeric;
BEGIN
  IF auth.uid() IS NULL THEN
    RETURN NEW;
  END IF;
  SELECT status, business_id, kind, fulfillment INTO ord FROM public.orders WHERE id = NEW.order_id;
  -- Las citas las crea book_service con los precios del catalogo.
  IF NOT FOUND OR ord.kind <> 'business' OR ord.fulfillment = 'service' THEN
    RETURN NEW;
  END IF;
  IF ord.status <> 'pending' THEN
    RAISE EXCEPTION 'El pedido ya no admite cambios';
  END IF;
  IF NEW.quantity < 1 THEN
    RAISE EXCEPTION 'La cantidad debe ser al menos 1';
  END IF;

  SELECT business_id, price, price_tiers INTO prod FROM public.products WHERE id = NEW.product_id;
  IF NOT FOUND OR prod.business_id <> ord.business_id THEN
    RAISE EXCEPTION 'El producto no pertenece a este negocio';
  END IF;

  -- Precio propio de la variante; si no tiene, el del producto con su escalon de mayoreo.
  SELECT v.price INTO v_price FROM public.product_variants v
  WHERE v.id = NEW.variant_id AND v.product_id = NEW.product_id;
  IF v_price IS NULL THEN
    SELECT least(prod.price, (t->>'price')::numeric) INTO v_price
    FROM jsonb_array_elements(prod.price_tiers) t
    WHERE (t->>'min')::numeric <= NEW.quantity
    ORDER BY (t->>'min')::numeric DESC LIMIT 1;
    v_price := coalesce(v_price, prod.price);
  END IF;
  NEW.price_at_order := v_price;

  IF jsonb_typeof(NEW.selected_modifiers) <> 'array' THEN
    RAISE EXCEPTION 'Extras no válidos';
  END IF;
  -- Sin grupo (apps anteriores): primero se acomodan las que solo caben en uno; las repetidas van después, antes al
  -- grupo que aún pide opciones y luego al que todavía tiene lugar. `n` guarda el orden en que llegaron.
  FOR m IN
    SELECT t.value || jsonb_build_object('n', t.n)
    FROM jsonb_array_elements(NEW.selected_modifiers) WITH ORDINALITY t(value, n)
    ORDER BY CASE WHEN t.value->>'group' IS NOT NULL THEN 0 ELSE (
      SELECT count(*) FROM public.product_modifiers pm
      JOIN public.modifier_group_options go ON go.group_id = pm.modifier_group_id
      JOIN public.modifier_options o ON o.id = go.option_id
      WHERE pm.product_id = NEW.product_id AND o.name = t.value->>'name') END, t.n
  LOOP
    SELECT o.name, o.extra_price, g.id AS group_id INTO opt
    FROM public.product_modifiers pm
    JOIN public.modifier_groups g ON g.id = pm.modifier_group_id
    JOIN public.modifier_group_options go ON go.group_id = g.id
    JOIN public.modifier_options o ON o.id = go.option_id
    CROSS JOIN LATERAL (SELECT count(*) AS n FROM jsonb_array_elements(mods) x WHERE x->>'group' = g.id::text) c
    WHERE pm.product_id = NEW.product_id AND o.name = m->>'name' AND o.is_available AND g.is_available
      AND (m->>'group' IS NULL OR g.id::text = m->>'group')
    ORDER BY c.n >= coalesce(g.min_selectable, 0),
      coalesce(g.max_selectable, 1) > 0 AND c.n >= coalesce(g.max_selectable, 1),
      pm.position
    LIMIT 1;
    IF NOT FOUND THEN
      RAISE EXCEPTION 'La opción "%" ya no está disponible', m->>'name';
    END IF;
    mods := mods || jsonb_build_array(jsonb_build_object('name', opt.name, 'price', opt.extra_price, 'group', opt.group_id, 'n', m->'n'));
  END LOOP;
  SELECT coalesce(jsonb_agg(x - 'n' ORDER BY (x->>'n')::int), '[]'::jsonb) INTO mods FROM jsonb_array_elements(mods) x;
  NEW.selected_modifiers := mods;

  -- Minimo y maximo de opciones por grupo.
  FOR grp IN
    SELECT g.id, g.name, coalesce(g.min_selectable, 0) AS min_sel, coalesce(g.max_selectable, 1) AS max_sel
    FROM public.product_modifiers pm
    JOIN public.modifier_groups g ON g.id = pm.modifier_group_id
    WHERE pm.product_id = NEW.product_id AND g.is_available
  LOOP
    SELECT count(*) INTO picked FROM jsonb_array_elements(mods) x WHERE x->>'group' = grp.id::text;
    IF picked < grp.min_sel THEN
      RAISE EXCEPTION 'Elige al menos % opción(es) en "%"', grp.min_sel, grp.name;
    END IF;
    IF grp.max_sel > 0 AND picked > grp.max_sel THEN
      RAISE EXCEPTION 'Elige máximo % opción(es) en "%"', grp.max_sel, grp.name;
    END IF;
  END LOOP;
  RETURN NEW;
END $function$;

-- ---------- El disparador del registro ----------
-- Existe en producción pero no estaba en ninguna migración: una base armada desde el repo no creaba los perfiles.
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_trigger WHERE tgrelid = 'auth.users'::regclass AND tgname = 'on_auth_user_created') THEN
    CREATE TRIGGER on_auth_user_created AFTER INSERT ON auth.users FOR EACH ROW EXECUTE FUNCTION public.handle_new_user();
  END IF;
END $$;
