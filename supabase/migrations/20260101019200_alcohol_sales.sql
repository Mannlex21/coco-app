-- Venta de alcohol: la autoriza el administrador por negocio, el producto se marca y el cliente declara ser mayor de edad.
ALTER TABLE public.businesses ADD COLUMN IF NOT EXISTS alcohol_allowed boolean NOT NULL DEFAULT false;
ALTER TABLE public.products ADD COLUMN IF NOT EXISTS is_alcohol boolean NOT NULL DEFAULT false;
ALTER TABLE public.orders ADD COLUMN IF NOT EXISTS has_alcohol boolean NOT NULL DEFAULT false;
ALTER TABLE public.users ADD COLUMN IF NOT EXISTS adult_confirmed_at timestamptz;

-- El dueño edita su negocio directamente: este permiso solo lo cambia el administrador (por la función de abajo).
-- Sin SECURITY DEFINER a propósito: current_user debe ser el rol de quien escribe.
CREATE OR REPLACE FUNCTION public.businesses_alcohol_guard() RETURNS trigger
  LANGUAGE plpgsql SET search_path = ''
  AS $$
BEGIN
  IF current_user IN ('anon', 'authenticated') THEN
    NEW.alcohol_allowed := CASE WHEN TG_OP = 'UPDATE' THEN OLD.alcohol_allowed ELSE false END;
  END IF;
  RETURN NEW;
END $$;
DROP TRIGGER IF EXISTS businesses_alcohol_guard ON public.businesses;
CREATE TRIGGER businesses_alcohol_guard BEFORE INSERT OR UPDATE ON public.businesses
  FOR EACH ROW EXECUTE FUNCTION public.businesses_alcohol_guard();

CREATE OR REPLACE FUNCTION public.products_alcohol_guard() RETURNS trigger
  LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
  AS $$
BEGIN
  IF NEW.is_alcohol AND (TG_OP = 'INSERT' OR NOT OLD.is_alcohol)
     AND NOT EXISTS (SELECT 1 FROM public.businesses b WHERE b.id = NEW.business_id AND b.alcohol_allowed) THEN
    RAISE EXCEPTION 'Tu negocio no tiene autorización para vender alcohol. Pídela a Coco';
  END IF;
  RETURN NEW;
END $$;
REVOKE ALL ON FUNCTION public.products_alcohol_guard() FROM PUBLIC, anon, authenticated;
DROP TRIGGER IF EXISTS products_alcohol_guard ON public.products;
CREATE TRIGGER products_alcohol_guard BEFORE INSERT OR UPDATE ON public.products
  FOR EACH ROW EXECUTE FUNCTION public.products_alcohol_guard();

CREATE OR REPLACE FUNCTION public.order_items_alcohol() RETURNS trigger
  LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
  AS $$
DECLARE
  allowed boolean;
BEGIN
  SELECT b.alcohol_allowed INTO allowed FROM public.products p JOIN public.businesses b ON b.id = p.business_id
  WHERE p.id = NEW.product_id AND p.is_alcohol;
  IF NOT FOUND THEN
    RETURN NULL;
  END IF;
  IF auth.uid() IS NOT NULL THEN
    IF NOT allowed THEN
      RAISE EXCEPTION 'Este negocio ya no puede vender alcohol. Quítalo de tu carrito';
    END IF;
    IF NOT EXISTS (SELECT 1 FROM public.orders o JOIN public.users u ON u.id = o.client_id
                   WHERE o.id = NEW.order_id AND u.adult_confirmed_at IS NOT NULL) THEN
      RAISE EXCEPTION 'Para pedir alcohol confirma que eres mayor de 18 años (actualiza la app si no te lo pregunta)';
    END IF;
  END IF;
  PERFORM set_config('coco.order_items_action', 'on', true);
  UPDATE public.orders SET has_alcohol = true WHERE id = NEW.order_id AND NOT has_alcohol;
  PERFORM set_config('coco.order_items_action', 'off', true);
  RETURN NULL;
END $$;
REVOKE ALL ON FUNCTION public.order_items_alcohol() FROM PUBLIC, anon, authenticated;
DROP TRIGGER IF EXISTS order_items_zz_alcohol ON public.order_items;
CREATE TRIGGER order_items_zz_alcohol AFTER INSERT ON public.order_items
  FOR EACH ROW EXECUTE FUNCTION public.order_items_alcohol();

-- ¿Hay que preguntarle la edad antes de pedir estos productos?
CREATE OR REPLACE FUNCTION public.alcohol_confirmation_needed(p_products uuid[]) RETURNS boolean
  LANGUAGE sql STABLE SECURITY DEFINER SET search_path = ''
  AS $$
  SELECT EXISTS (SELECT 1 FROM public.products WHERE id = ANY (p_products) AND is_alcohol)
     AND NOT EXISTS (SELECT 1 FROM public.users WHERE id = auth.uid() AND adult_confirmed_at IS NOT NULL)
$$;

CREATE OR REPLACE FUNCTION public.confirm_adult() RETURNS void
  LANGUAGE sql SECURITY DEFINER SET search_path = ''
  AS $$
  UPDATE public.users SET adult_confirmed_at = now() WHERE id = auth.uid() AND adult_confirmed_at IS NULL
$$;

-- Administrador: sin p_allowed solo consulta; con él, autoriza o retira.
CREATE OR REPLACE FUNCTION public.app_admin_alcohol(p_business uuid, p_allowed boolean DEFAULT NULL) RETURNS boolean
  LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
  AS $$
DECLARE
  result boolean;
BEGIN
  PERFORM public.assert_admin();
  IF p_allowed IS NOT NULL THEN
    UPDATE public.businesses SET alcohol_allowed = p_allowed WHERE id = p_business;
  END IF;
  SELECT alcohol_allowed INTO result FROM public.businesses WHERE id = p_business;
  RETURN result;
END $$;

REVOKE ALL ON FUNCTION public.alcohol_confirmation_needed(uuid[]), public.confirm_adult(), public.app_admin_alcohol(uuid, boolean) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.alcohol_confirmation_needed(uuid[]), public.confirm_adult(), public.app_admin_alcohol(uuid, boolean) TO authenticated;

NOTIFY pgrst, 'reload schema';
