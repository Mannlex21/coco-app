-- L-56: un repartidor que se pone En línea (o agrega un municipio) no recibía los pedidos y mandados que ya
-- estaban esperando. Causa: available_independents() exige un latido (driver_presence) de los últimos
-- driver_presence_ttl(); fuera de línea la app no manda latidos, así que al conectarse su presencia está vencida,
-- offer_open_orders_to_driver no le ofrece nada, y el latido que llega después no volvía a ofrecer.
--
--  * driver_online_offers: ponerse En línea desde la propia cuenta cuenta como latido (antes de ofrecer).
--  * driver_heartbeat: si la presencia estaba vencida (o no existía), al renovarla se le ofrecen los pedidos
--    abiertos que cubre (offer_open_orders_to_driver ya filtra en línea, vehículo y municipios).
--
-- Reversible: restaurar driver_online_offers (3100) y driver_heartbeat (2700).

CREATE OR REPLACE FUNCTION public.driver_online_offers() RETURNS trigger
  LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
  AS $$
BEGIN
  IF NEW.is_online AND NEW.driver_id = auth.uid() THEN
    INSERT INTO public.driver_presence (driver_id, last_seen_at) VALUES (NEW.driver_id, now())
    ON CONFLICT (driver_id) DO UPDATE SET last_seen_at = now();
  END IF;
  PERFORM public.offer_open_orders_to_driver(NEW.driver_id);
  RETURN NEW;
END $$;
REVOKE ALL ON FUNCTION public.driver_online_offers() FROM PUBLIC, anon, authenticated;

CREATE OR REPLACE FUNCTION public.driver_heartbeat() RETURNS void
  LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
  AS $$
DECLARE
  was_present boolean;
BEGIN
  IF NOT public.is_driver() THEN
    RAISE EXCEPTION 'Solo un repartidor puede reportar presencia';
  END IF;
  SELECT last_seen_at > now() - public.driver_presence_ttl() INTO was_present
  FROM public.driver_presence WHERE driver_id = auth.uid();
  INSERT INTO public.driver_presence (driver_id, last_seen_at) VALUES (auth.uid(), now())
  ON CONFLICT (driver_id) DO UPDATE SET last_seen_at = now();
  IF NOT coalesce(was_present, false) THEN
    PERFORM public.offer_open_orders_to_driver(auth.uid());
  END IF;
END $$;
REVOKE ALL ON FUNCTION public.driver_heartbeat() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.driver_heartbeat() TO authenticated;
