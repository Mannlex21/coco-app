-- L-74: el aviso «Cita sin confirmar» (strike_warning) y la suspensión solo corresponden cuando el
-- negocio dejó vencer la cita sin responder (expire_pending_orders: 'El negocio no respondió a tiempo').
-- Antes el trigger se disparaba con cualquier cancelación del sistema de una cita pendiente, así que un
-- apartado vencido (expire_unpaid_deposits) o un cliente que no confirmó el nuevo horario también le
-- mandaban al negocio «Van 0 de 3». El conteo de la función ya filtraba por ese motivo; ahora el
-- disparo también. La función orders_unconfirmed_strike (9400) no cambia.
DROP TRIGGER IF EXISTS orders_unconfirmed_strike ON public.orders;
CREATE TRIGGER orders_unconfirmed_strike AFTER UPDATE OF status ON public.orders
  FOR EACH ROW WHEN (OLD.status = 'pending' AND NEW.status = 'cancelled' AND NEW.cancelled_by = 'system'
                     AND NEW.fulfillment = 'service' AND NEW.business_id IS NOT NULL
                     AND NEW.accepted_at IS NULL
                     AND NEW.cancellation_reason = 'El negocio no respondió a tiempo')
  EXECUTE FUNCTION public.orders_unconfirmed_strike();
