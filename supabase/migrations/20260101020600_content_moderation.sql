-- Moderación sin revisar producto por producto: lista de palabras prohibidas, reportes de clientes y
-- administración del catálogo de cada negocio (ocultar o eliminar). Compatible con las apps publicadas:
-- ocultar es pausar (is_available = false) con candado, y eso ya lo respetan la tienda, la búsqueda y el pedido.

-- ------------------------------------------------------------------ palabras prohibidas

CREATE TABLE public.banned_words (
  word text PRIMARY KEY CHECK (word ~ '^[a-z0-9]+( [a-z0-9]+)*$' AND length(word) BETWEEN 3 AND 40),
  created_at timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE public.banned_words ENABLE ROW LEVEL SECURITY;  -- solo por funciones

-- Sin alcohol (tiene su propia autorización). Se edita en app-admin > Más > Catálogos.
INSERT INTO public.banned_words (word) VALUES
  ('cocaina'), ('marihuana'), ('mariguana'), ('cannabis'), ('metanfetamina'), ('fentanilo'), ('heroina'), ('lsd'),
  ('porno'), ('pornografia'), ('clonazepam'), ('rivotril'), ('alprazolam'), ('diazepam'), ('tramadol'), ('oxicodona'),
  ('misoprostol'), ('viagra'), ('sildenafil'), ('amoxicilina'), ('penicilina'), ('vape'), ('vapeador'),
  ('cigarro electronico'), ('arma de fuego'), ('municion');

CREATE FUNCTION public.plain_words(p text) RETURNS text
LANGUAGE sql IMMUTABLE PARALLEL SAFE SET search_path TO ''
AS $$ SELECT btrim(regexp_replace(public.fuzzy_text(p), '[^a-z0-9]+', ' ', 'g')) $$;

-- La primera palabra prohibida que aparece completa (o en plural); NULL si no hay. «vino» no está en «vinagre».
CREATE FUNCTION public.banned_word_in(p text) RETURNS text
LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO ''
AS $$
  SELECT w.word FROM public.banned_words w
  WHERE ' ' || public.plain_words(p) || ' ' ~ (' ' || w.word || '(s|es)? ')
  LIMIT 1
$$;
REVOKE ALL ON FUNCTION public.banned_word_in(text) FROM PUBLIC, anon, authenticated;

-- Solo revisa lo que cambia: una palabra nueva en la lista no traba lo que ya existía (admin lo ve marcado).
CREATE FUNCTION public.banned_words_guard() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path TO ''
AS $$
DECLARE
  n jsonb := to_jsonb(NEW);
  o jsonb := CASE WHEN TG_OP = 'UPDATE' THEN to_jsonb(OLD) ELSE '{}'::jsonb END;
  col text;
  hit text;
BEGIN
  IF auth.uid() IS NULL OR public.is_admin() THEN
    RETURN NEW;
  END IF;
  -- Un upsert (reordenar) pasa por INSERT aunque la fila ya exista: se compara contra lo guardado.
  IF TG_OP = 'INSERT' THEN
    EXECUTE format('SELECT to_jsonb(t) FROM public.%I t WHERE t.id = $1', TG_TABLE_NAME) INTO o USING NEW.id;
    o := coalesce(o, '{}'::jsonb);
  END IF;
  FOREACH col IN ARRAY TG_ARGV LOOP
    IF n ->> col IS DISTINCT FROM o ->> col THEN
      hit := public.banned_word_in(n ->> col);
      IF hit IS NOT NULL THEN
        RAISE EXCEPTION 'Coco no permite «%» en el catálogo. Si es un error, escríbenos.', hit;
      END IF;
    END IF;
  END LOOP;
  RETURN NEW;
END $$;

CREATE TRIGGER products_banned_words BEFORE INSERT OR UPDATE ON public.products
  FOR EACH ROW EXECUTE FUNCTION public.banned_words_guard('name', 'description', 'variant_names', 'attachment_label');
CREATE TRIGGER product_variants_banned_words BEFORE INSERT OR UPDATE ON public.product_variants
  FOR EACH ROW EXECUTE FUNCTION public.banned_words_guard('value1', 'value2');
CREATE TRIGGER sections_banned_words BEFORE INSERT OR UPDATE ON public.sections
  FOR EACH ROW EXECUTE FUNCTION public.banned_words_guard('name', 'description');
CREATE TRIGGER modifier_groups_banned_words BEFORE INSERT OR UPDATE ON public.modifier_groups
  FOR EACH ROW EXECUTE FUNCTION public.banned_words_guard('name', 'internal_name');
CREATE TRIGGER modifier_options_banned_words BEFORE INSERT OR UPDATE ON public.modifier_options
  FOR EACH ROW EXECUTE FUNCTION public.banned_words_guard('name');
CREATE TRIGGER cross_sell_groups_banned_words BEFORE INSERT OR UPDATE ON public.product_cross_sell_groups
  FOR EACH ROW EXECUTE FUNCTION public.banned_words_guard('name');
CREATE TRIGGER businesses_banned_words BEFORE INSERT OR UPDATE ON public.businesses
  FOR EACH ROW EXECUTE FUNCTION public.banned_words_guard('name', 'description');

-- ------------------------------------------------------------------ ocultar con candado

ALTER TABLE public.products ADD COLUMN admin_hidden boolean NOT NULL DEFAULT false;
ALTER TABLE public.sections ADD COLUMN admin_hidden boolean NOT NULL DEFAULT false;
ALTER TABLE public.modifier_groups ADD COLUMN admin_hidden boolean NOT NULL DEFAULT false;
ALTER TABLE public.modifier_options ADD COLUMN admin_hidden boolean NOT NULL DEFAULT false;
ALTER TABLE public.product_cross_sell_groups ADD COLUMN admin_hidden boolean NOT NULL DEFAULT false;

CREATE FUNCTION public.admin_hidden_guard() RETURNS trigger
LANGUAGE plpgsql SET search_path TO ''
AS $$
BEGIN
  IF auth.uid() IS NULL OR public.is_admin() THEN
    RETURN NEW;
  END IF;
  IF TG_OP = 'INSERT' THEN
    NEW.admin_hidden := false;
  ELSIF NEW.admin_hidden IS DISTINCT FROM OLD.admin_hidden OR (OLD.admin_hidden AND NEW.is_available) THEN
    RAISE EXCEPTION 'Coco ocultó esto: no puedes activarlo. Escríbenos si crees que es un error.';
  END IF;
  RETURN NEW;
END $$;

CREATE TRIGGER products_admin_hidden BEFORE INSERT OR UPDATE ON public.products
  FOR EACH ROW EXECUTE FUNCTION public.admin_hidden_guard();
CREATE TRIGGER sections_admin_hidden BEFORE INSERT OR UPDATE ON public.sections
  FOR EACH ROW EXECUTE FUNCTION public.admin_hidden_guard();
CREATE TRIGGER modifier_groups_admin_hidden BEFORE INSERT OR UPDATE ON public.modifier_groups
  FOR EACH ROW EXECUTE FUNCTION public.admin_hidden_guard();
CREATE TRIGGER modifier_options_admin_hidden BEFORE INSERT OR UPDATE ON public.modifier_options
  FOR EACH ROW EXECUTE FUNCTION public.admin_hidden_guard();
CREATE TRIGGER cross_sell_groups_admin_hidden BEFORE INSERT OR UPDATE ON public.product_cross_sell_groups
  FOR EACH ROW EXECUTE FUNCTION public.admin_hidden_guard();

-- Sin copias de lo oculto (la copia nacería sin candado).
CREATE OR REPLACE FUNCTION public.duplicate_product(p_product_id uuid) RETURNS uuid
LANGUAGE plpgsql SECURITY DEFINER SET search_path TO ''
AS $$
DECLARE
  src public.products;
  new_id uuid;
BEGIN
  SELECT * INTO src FROM public.products WHERE id = p_product_id;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Producto no encontrado';
  END IF;
  IF NOT public.has_business_permission(src.business_id, 'catalog_edit') THEN
    RAISE EXCEPTION 'No tienes permiso para esto en este negocio';
  END IF;
  IF src.admin_hidden THEN
    RAISE EXCEPTION 'Coco ocultó este producto: no se puede duplicar';
  END IF;

  INSERT INTO public.products (
    business_id, name, description, price, image_url, show_image, is_available,
    max_per_order, tags, compare_at_price, calories
  )
  VALUES (
    src.business_id, src.name || ' (copia)', src.description, src.price, src.image_url, src.show_image,
    src.is_available, src.max_per_order, src.tags, src.compare_at_price, src.calories
  )
  RETURNING id INTO new_id;

  INSERT INTO public.product_sections (product_id, section_id)
  SELECT new_id, section_id FROM public.product_sections WHERE product_id = p_product_id;
  INSERT INTO public.product_modifiers (product_id, modifier_group_id, position)
  SELECT new_id, modifier_group_id, position FROM public.product_modifiers WHERE product_id = p_product_id;
  PERFORM public.duplicate_product_extras(p_product_id, new_id);
  RETURN new_id;
END $$;

-- ------------------------------------------------------------------ reportes de clientes

CREATE TABLE public.content_reports (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  reporter_id uuid NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
  business_id uuid NOT NULL REFERENCES public.businesses(id) ON DELETE CASCADE,
  -- Sin llave foránea: con SET NULL, borrar un producto reportado chocaba con otro reporte abierto del mismo cliente
  -- y dejaba al negocio sin poder borrar el producto ni su cuenta.
  product_id uuid,
  product_name text,
  reason text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  resolved_at timestamptz
);
CREATE UNIQUE INDEX content_reports_open_once ON public.content_reports
  (reporter_id, business_id, coalesce(product_id, '00000000-0000-0000-0000-000000000000'::uuid))
  WHERE resolved_at IS NULL;
CREATE INDEX content_reports_open ON public.content_reports (business_id) WHERE resolved_at IS NULL;
ALTER TABLE public.content_reports ENABLE ROW LEVEL SECURITY;  -- solo por funciones

CREATE FUNCTION public.report_content(p_business uuid, p_reason text, p_product uuid DEFAULT NULL) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path TO ''
AS $$
DECLARE
  why text := left(btrim(coalesce(p_reason, '')), 250);
  biz text;
  prod text;
BEGIN
  IF auth.uid() IS NULL THEN
    RAISE EXCEPTION 'Inicia sesión para reportar';
  END IF;
  IF why = '' THEN
    RAISE EXCEPTION 'Elige un motivo';
  END IF;
  SELECT name INTO biz FROM public.businesses WHERE id = p_business AND status = 'active';
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Este negocio ya no está disponible';
  END IF;
  IF p_product IS NOT NULL THEN
    SELECT name INTO prod FROM public.products WHERE id = p_product AND business_id = p_business;
    IF NOT FOUND THEN
      RAISE EXCEPTION 'Este producto ya no está disponible';
    END IF;
  END IF;
  IF (SELECT count(*) FROM public.content_reports
      WHERE reporter_id = auth.uid() AND created_at > now() - interval '1 day') >= 10 THEN
    RAISE EXCEPTION 'Ya enviaste varios reportes hoy. Inténtalo mañana.';
  END IF;
  INSERT INTO public.content_reports (reporter_id, business_id, product_id, product_name, reason)
  VALUES (auth.uid(), p_business, p_product, prod, why)
  ON CONFLICT DO NOTHING;
  IF FOUND THEN
    PERFORM public.notify_admins('admin_content', 'Contenido reportado', coalesce(prod || ' · ', '') || biz || ': ' || why);
  END IF;
END $$;

CREATE FUNCTION public.app_admin_content_reports(p_limit integer DEFAULT 50, p_offset integer DEFAULT 0)
RETURNS TABLE(business_id uuid, business_name text, product_id uuid, product_name text, reasons text,
              reports integer, created_at timestamptz)
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path TO ''
AS $$
#variable_conflict use_column
BEGIN
  PERFORM public.assert_admin();
  RETURN QUERY
  SELECT r.business_id, b.name::text, r.product_id, max(r.product_name), string_agg(DISTINCT r.reason, ' · '),
         count(*)::int, min(r.created_at)
  FROM public.content_reports r
  JOIN public.businesses b ON b.id = r.business_id
  WHERE r.resolved_at IS NULL
  GROUP BY r.business_id, b.name, r.product_id
  ORDER BY min(r.created_at)
  LIMIT greatest(1, least(coalesce(p_limit, 50), 100)) OFFSET greatest(0, coalesce(p_offset, 0));
END $$;

CREATE FUNCTION public.app_admin_resolve_content_report(p_business uuid, p_product uuid) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path TO ''
AS $$
BEGIN
  PERFORM public.assert_admin();
  UPDATE public.content_reports SET resolved_at = now()
  WHERE business_id = p_business AND product_id IS NOT DISTINCT FROM p_product AND resolved_at IS NULL;
  PERFORM public.admin_log('content_report_closed', 'business', p_business::text, jsonb_build_object('product', p_product));
END $$;

-- El aviso de un reporte tiene tipo propio (no se apaga junto con las aprobaciones) y llega a la app admin.
CREATE OR REPLACE FUNCTION public.notification_app(p_user uuid, p_data jsonb) RETURNS text
  LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = ''
  AS $$
DECLARE
  t text := p_data ->> 'type';
  ord record;
  owns boolean;
BEGIN
  IF t IN ('order_offer', 'order_assigned', 'order_unassigned', 'counteroffer_rejected', 'cash_confirmed',
           'link_updated', 'driver_invitation', 'settlement_reviewed') THEN
    RETURN 'driver';
  ELSIF t IN ('new_order', 'order_reminder', 'no_driver', 'order_cancelled', 'order_expired', 'deposit_reported',
              'service_report', 'client_report', 'refund_pending', 'reschedule_accepted', 'cash_handed',
              'business_status', 'business_warning', 'strike_warning', 'driver_accepted', 'driver_left',
              'staff_left', 'staff_removed', 'staff_invitation', 'staff_joined', 'staff_status') THEN
    RETURN 'business';
  ELSIF t IN ('order_confirmed', 'order_cancelled_by_business', 'order_expired_client', 'errand_expired',
              'errand_counteroffer', 'deposit_received', 'refund_done', 'reschedule_proposed', 'order_rescheduled',
              'report_resolved', 'client_warning') THEN
    RETURN 'client';
  ELSIF t IN ('admin_approval', 'admin_receipt', 'admin_report', 'admin_access', 'admin_content', 'admin_review') THEN
    RETURN 'admin';
  ELSIF t = 'account_status' AND p_data ? 'approved' THEN
    RETURN 'driver';
  ELSIF t = 'billing' THEN
    owns := EXISTS (SELECT 1 FROM public.businesses WHERE "ownerId" = p_user);
    IF NOT owns THEN
      RETURN 'driver';
    END IF;
    RETURN CASE WHEN public.account_has_role(p_user, 'driver') THEN NULL ELSE 'business' END;
  END IF;

  IF p_data ->> 'orderId' IS NULL THEN
    RETURN NULL;
  END IF;
  SELECT client_id, driver_id, business_id INTO ord FROM public.orders WHERE id = (p_data ->> 'orderId')::uuid;
  IF NOT FOUND THEN
    RETURN NULL;
  END IF;
  IF ord.client_id = p_user THEN
    RETURN 'client';
  ELSIF ord.driver_id = p_user THEN
    RETURN 'driver';
  ELSIF EXISTS (SELECT 1 FROM public.businesses WHERE id = ord.business_id AND "ownerId" = p_user)
     OR EXISTS (SELECT 1 FROM public.business_staff WHERE business_id = ord.business_id AND user_id = p_user) THEN
    RETURN 'business';
  END IF;
  RETURN 'driver'; -- repartidor que ya no tiene el pedido (se lo quitaron o se canceló)
END $$;

-- ------------------------------------------------------------------ administración del catálogo

CREATE FUNCTION public.app_admin_business_catalog(p_business uuid) RETURNS jsonb
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path TO ''
AS $$
DECLARE
  result jsonb;
BEGIN
  PERFORM public.assert_admin();
  SELECT jsonb_build_object(
    'business', jsonb_build_object('name', b.name, 'description', b.description, 'logo_url', b."logoUrl",
      'cover_url', b."coverUrl", 'banned', public.banned_word_in(concat_ws(' ', b.name, b.description))),
    'products', coalesce((SELECT jsonb_agg(jsonb_build_object(
        'id', p.id, 'name', p.name, 'description', p.description, 'price', p.price,
        'details', nullif(concat_ws(' · ', nullif(array_to_string(p.variant_names, ', '), ''),
          (SELECT string_agg(concat_ws(' ', v.value1, v.value2), ', ' ORDER BY v.position)
           FROM public.product_variants v WHERE v.product_id = p.id),
          'Adjunto: ' || nullif(p.attachment_label, '')), ''),
        'images', to_jsonb(array_remove(ARRAY[p.image_url] || p.extra_images || ARRAY(
          SELECT v.image_url FROM public.product_variants v WHERE v.product_id = p.id ORDER BY v.position), NULL)),
        'available', p.is_available, 'hidden', p.admin_hidden,
        'banned', public.banned_word_in(concat_ws(' ', p.name, p.description, array_to_string(p.variant_names, ' '),
          p.attachment_label, (SELECT string_agg(concat_ws(' ', v.value1, v.value2), ' ')
                               FROM public.product_variants v WHERE v.product_id = p.id)))
      ) ORDER BY lower(p.name)) FROM public.products p WHERE p.business_id = b.id), '[]'::jsonb),
    'sections', coalesce((SELECT jsonb_agg(jsonb_build_object(
        'id', s.id, 'name', s.name, 'description', s.description, 'available', s.is_available,
        'hidden', s.admin_hidden, 'banned', public.banned_word_in(concat_ws(' ', s.name, s.description))
      ) ORDER BY lower(s.name)) FROM public.sections s WHERE s.business_id = b.id), '[]'::jsonb),
    'groups', coalesce((SELECT jsonb_agg(jsonb_build_object(
        'id', g.id, 'name', g.name, 'available', g.is_available, 'hidden', g.admin_hidden,
        'banned', public.banned_word_in(concat_ws(' ', g.name, g.internal_name))
      ) ORDER BY lower(g.name)) FROM public.modifier_groups g WHERE g.business_id = b.id), '[]'::jsonb),
    'options', coalesce((SELECT jsonb_agg(jsonb_build_object(
        'id', o.id, 'name', o.name, 'price', o.extra_price,
        'images', to_jsonb(array_remove(ARRAY[o.image_url], NULL)),
        'available', o.is_available, 'hidden', o.admin_hidden, 'banned', public.banned_word_in(o.name)
      ) ORDER BY lower(o.name)) FROM public.modifier_options o WHERE o.business_id = b.id), '[]'::jsonb),
    'suggestions', coalesce((SELECT jsonb_agg(jsonb_build_object(
        'id', c.id, 'name', c.name, 'description', 'En «' || p.name || '»', 'available', c.is_available,
        'hidden', c.admin_hidden, 'banned', public.banned_word_in(c.name)
      ) ORDER BY lower(c.name), lower(p.name)) FROM public.product_cross_sell_groups c
      JOIN public.products p ON p.id = c.origin_product_id WHERE p.business_id = b.id), '[]'::jsonb),
    'history', coalesce((SELECT jsonb_agg(jsonb_build_object('action', h.action, 'detail', h.detail, 'created_at', h.created_at)
        ORDER BY h.created_at DESC)
      FROM (SELECT l.action, l.detail, l.created_at FROM public.admin_audit_log l
            WHERE l.target_type = 'business' AND l.target_id = b.id::text
              AND l.action IN ('business_warned', 'content_hidden', 'content_shown', 'content_removed', 'content_report_closed')
            ORDER BY l.created_at DESC LIMIT 30) h), '[]'::jsonb))
  INTO result
  FROM public.businesses b WHERE b.id = p_business;
  IF result IS NULL THEN
    RAISE EXCEPTION 'Negocio no encontrado';
  END IF;
  RETURN result;
END $$;

-- p_kind: product | section | group | option | suggestion | business
-- p_action: hide | show | remove | remove_images (en business: remove_logo | remove_cover | remove_description)
-- Devuelve {kept, files}: files son las fotos que ya nadie usa y la app borra del almacenamiento.
CREATE FUNCTION public.app_admin_moderate(p_business uuid, p_kind text, p_id uuid, p_action text, p_reason text DEFAULT NULL)
RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path TO ''
AS $$
DECLARE
  why text := btrim(coalesce(p_reason, ''));
  tbl text := CASE p_kind WHEN 'product' THEN 'products' WHEN 'section' THEN 'sections'
                          WHEN 'group' THEN 'modifier_groups' WHEN 'option' THEN 'modifier_options'
                          WHEN 'suggestion' THEN 'product_cross_sell_groups' END;
  label text;
  urls text[] := '{}';
  files text[];
  kept boolean := false;
  -- Cómo estaba antes del candado (NULL si ya estaba oculto); «mostrar» lo devuelve así.
  was boolean;
  back boolean;
  owner_id uuid;
  biz public.businesses;
BEGIN
  PERFORM public.assert_admin();
  SELECT * INTO biz FROM public.businesses WHERE id = p_business;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Negocio no encontrado';
  END IF;
  owner_id := biz."ownerId";
  IF coalesce(p_action, '') <> 'show' AND char_length(why) NOT BETWEEN 5 AND 300 THEN
    RAISE EXCEPTION 'Escribe el motivo (entre 5 y 300 caracteres)';
  END IF;

  IF p_kind = 'business' THEN
    IF p_action = 'remove_logo' THEN
      urls := ARRAY[biz."logoUrl"]; label := 'Logo';
      UPDATE public.businesses SET "logoUrl" = NULL WHERE id = p_business;
    ELSIF p_action = 'remove_cover' THEN
      urls := ARRAY[biz."coverUrl"]; label := 'Portada';
      UPDATE public.businesses SET "coverUrl" = NULL WHERE id = p_business;
    ELSIF p_action = 'remove_description' THEN
      label := 'Descripción';
      UPDATE public.businesses SET description = NULL WHERE id = p_business;
    ELSE
      RAISE EXCEPTION 'Acción no válida';
    END IF;
  ELSE
    IF tbl IS NULL OR p_action IS NULL OR p_action NOT IN ('hide', 'show', 'remove', 'remove_images') THEN
      RAISE EXCEPTION 'Acción no válida';
    END IF;
    IF p_kind = 'suggestion' THEN
      -- No tienen business_id: son del negocio por su producto.
      SELECT c.name, CASE WHEN NOT c.admin_hidden THEN c.is_available END INTO label, was
      FROM public.product_cross_sell_groups c JOIN public.products p ON p.id = c.origin_product_id
      WHERE c.id = p_id AND p.business_id = p_business FOR UPDATE OF c;
    ELSE
      EXECUTE format('SELECT name, CASE WHEN NOT admin_hidden THEN is_available END FROM public.%I
                      WHERE id = $1 AND business_id = $2 FOR UPDATE', tbl)
        INTO label, was USING p_id, p_business;
    END IF;
    IF label IS NULL THEN
      RAISE EXCEPTION 'Ya no existe: actualiza la pantalla';
    END IF;
    IF p_action = 'show' THEN
      IF was IS NOT NULL THEN
        RAISE EXCEPTION 'No está oculto: actualiza la pantalla';
      END IF;
      SELECT (l.detail ->> 'was_available')::boolean INTO back FROM public.admin_audit_log l
      WHERE l.target_type = 'business' AND l.target_id = p_business::text
        AND l.detail ->> 'id' = p_id::text AND l.detail ? 'was_available'
      ORDER BY l.created_at DESC LIMIT 1;
      back := coalesce(back, true);
    END IF;

    IF p_action IN ('remove', 'remove_images') THEN
      IF p_kind = 'product' THEN
        SELECT ARRAY[p.image_url] || p.extra_images ||
               ARRAY(SELECT v.image_url FROM public.product_variants v WHERE v.product_id = p.id)
          INTO urls FROM public.products p WHERE p.id = p_id;
        UPDATE public.products SET image_url = NULL, extra_images = '{}' WHERE id = p_id;
        UPDATE public.product_variants SET image_url = NULL WHERE product_id = p_id;
      ELSIF p_kind = 'option' THEN
        SELECT ARRAY[o.image_url] INTO urls FROM public.modifier_options o WHERE o.id = p_id;
        UPDATE public.modifier_options SET image_url = NULL WHERE id = p_id;
      END IF;
    END IF;
    -- Un duplicado comparte la foto: quitarla es quitarla de todo lo del negocio que la use.
    IF p_action = 'remove_images' THEN
      UPDATE public.products
      SET image_url = CASE WHEN image_url = ANY (urls) THEN NULL ELSE image_url END,
          extra_images = ARRAY(SELECT x FROM unnest(extra_images) x WHERE NOT coalesce(x = ANY (urls), false))
      WHERE business_id = p_business AND (image_url = ANY (urls) OR extra_images && urls);
      UPDATE public.product_variants v SET image_url = NULL FROM public.products p
      WHERE p.id = v.product_id AND p.business_id = p_business AND v.image_url = ANY (urls);
      UPDATE public.modifier_options SET image_url = NULL WHERE business_id = p_business AND image_url = ANY (urls);
    END IF;

    -- Atendido: sale de la cola de reportes.
    IF p_kind = 'product' AND p_action <> 'show' THEN
      UPDATE public.content_reports SET resolved_at = now() WHERE product_id = p_id AND resolved_at IS NULL;
    END IF;

    IF p_action IN ('hide', 'show') THEN
      EXECUTE format('UPDATE public.%I SET admin_hidden = $1, is_available = $2 WHERE id = $3', tbl)
        USING p_action = 'hide', coalesce(back, false), p_id;
    ELSIF p_action = 'remove' THEN
      -- Un producto ya pedido no se puede borrar (historial): queda oculto, sin fotos y fuera del menú.
      kept := p_kind = 'product' AND EXISTS (SELECT 1 FROM public.order_items i WHERE i.product_id = p_id);
      IF kept THEN
        UPDATE public.products SET admin_hidden = true, is_available = false WHERE id = p_id;
        DELETE FROM public.product_sections WHERE product_id = p_id;
      ELSE
        EXECUTE format('DELETE FROM public.%I WHERE id = $1', tbl) USING p_id;
      END IF;
    END IF;
  END IF;

  SELECT coalesce(array_agg(DISTINCT u), '{}') INTO files FROM unnest(urls) u
  WHERE u IS NOT NULL
    AND NOT EXISTS (SELECT 1 FROM public.products p WHERE p.image_url = u OR u = ANY (p.extra_images))
    AND NOT EXISTS (SELECT 1 FROM public.product_variants v WHERE v.image_url = u)
    AND NOT EXISTS (SELECT 1 FROM public.modifier_options o WHERE o.image_url = u)
    AND NOT EXISTS (SELECT 1 FROM public.businesses b WHERE b."logoUrl" = u OR b."coverUrl" = u);

  PERFORM public.admin_log(
    CASE p_action WHEN 'hide' THEN 'content_hidden' WHEN 'show' THEN 'content_shown' ELSE 'content_removed' END,
    'business', p_business::text,
    jsonb_build_object('kind', p_kind, 'id', p_id, 'name', label, 'action', p_action, 'reason', nullif(why, ''))
      || CASE WHEN was IS NULL THEN '{}'::jsonb ELSE jsonb_build_object('was_available', was) END);
  PERFORM public.send_push(ARRAY[owner_id], 'Aviso de la plataforma',
    CASE p_action WHEN 'hide' THEN 'Ocultamos «' || label || '»: ' || why
                  WHEN 'show' THEN CASE WHEN back THEN 'Volvimos a mostrar «' || label || '».'
                                        ELSE 'Quitamos el bloqueo de «' || label || '»: sigue en pausa, como lo tenías.' END
                  WHEN 'remove' THEN 'Eliminamos «' || label || '»: ' || why
                  WHEN 'remove_images' THEN 'Quitamos las fotos de «' || label || '»: ' || why
                  ELSE 'Quitamos «' || label || '» de tu negocio: ' || why END,
    jsonb_build_object('type', 'business_warning', 'businessId', p_business));
  RETURN jsonb_build_object('kept', kept, 'files', to_jsonb(files));
END $$;

-- ------------------------------------------------------------------ lista editable

CREATE FUNCTION public.app_admin_banned_words() RETURNS SETOF text
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path TO ''
AS $$
BEGIN
  PERFORM public.assert_admin();
  RETURN QUERY SELECT w.word FROM public.banned_words w ORDER BY w.word;
END $$;

CREATE FUNCTION public.app_admin_set_banned_word(p_word text, p_on boolean) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path TO ''
AS $$
DECLARE
  w text := public.plain_words(p_word);
BEGIN
  PERFORM public.assert_admin();
  IF char_length(w) NOT BETWEEN 3 AND 40 THEN
    RAISE EXCEPTION 'La palabra debe tener entre 3 y 40 letras';
  END IF;
  IF p_on THEN
    INSERT INTO public.banned_words (word) VALUES (w) ON CONFLICT DO NOTHING;
  ELSE
    DELETE FROM public.banned_words WHERE word = w;
  END IF;
  PERFORM public.admin_log(CASE WHEN p_on THEN 'banned_word_added' ELSE 'banned_word_removed' END, 'word', w);
END $$;

REVOKE ALL ON FUNCTION
  public.report_content(uuid, text, uuid), public.app_admin_content_reports(integer, integer),
  public.app_admin_resolve_content_report(uuid, uuid), public.app_admin_business_catalog(uuid),
  public.app_admin_moderate(uuid, text, uuid, text, text), public.app_admin_banned_words(),
  public.app_admin_set_banned_word(text, boolean)
FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION
  public.report_content(uuid, text, uuid), public.app_admin_content_reports(integer, integer),
  public.app_admin_resolve_content_report(uuid, uuid), public.app_admin_business_catalog(uuid),
  public.app_admin_moderate(uuid, text, uuid, text, text), public.app_admin_banned_words(),
  public.app_admin_set_banned_word(text, boolean)
TO authenticated;
