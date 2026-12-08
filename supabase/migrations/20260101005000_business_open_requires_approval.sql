-- Un negocio solo puede estar abierto si la plataforma lo aprobó (status = 'active').
-- Antes el trigger solo cerraba los suspendidos y desactivados; uno pendiente de aprobación podía abrirse.
-- Se redefine businesses_guard con el cuerpo vigente (20260101004500) y se amplía la última regla.

CREATE OR REPLACE FUNCTION public.businesses_guard() RETURNS trigger
  LANGUAGE plpgsql SET search_path = ''
  AS $$
BEGIN
  IF auth.uid() IS NOT NULL AND coalesce(current_setting('coco.business_admin', true), '') <> 'on' THEN
    IF TG_OP = 'INSERT' THEN
      NEW.status := 'pending_approval';
      NEW.plan := 'free';
      NEW."weeklyDebt" := 0;
      NEW."platformFee" := 0;
      NEW.rating := 0;
      NEW."totalOrders" := 0;
      NEW."deactivatedFrom" := NULL;
      NEW.free_shipping_sponsor := 'business';
    ELSIF NEW.status IS DISTINCT FROM OLD.status
       OR NEW.plan IS DISTINCT FROM OLD.plan
       OR NEW."platformFee" IS DISTINCT FROM OLD."platformFee"
       OR NEW."weeklyDebt" IS DISTINCT FROM OLD."weeklyDebt"
       OR NEW."lastPaymentDate" IS DISTINCT FROM OLD."lastPaymentDate"
       OR NEW."paymentDeadline" IS DISTINCT FROM OLD."paymentDeadline"
       OR NEW.rating IS DISTINCT FROM OLD.rating
       OR NEW."totalOrders" IS DISTINCT FROM OLD."totalOrders"
       OR NEW."deactivatedFrom" IS DISTINCT FROM OLD."deactivatedFrom"
       OR NEW.free_shipping_sponsor IS DISTINCT FROM OLD.free_shipping_sponsor
       OR NEW."ownerId" IS DISTINCT FROM OLD."ownerId" THEN
      RAISE EXCEPTION 'No puedes modificar ese dato del negocio';
    END IF;
  END IF;

  -- Pendiente de aprobación, suspendido o desactivado: no puede estar abierto.
  IF NEW.status IS DISTINCT FROM 'active' THEN
    NEW."isOpen" := false;
  END IF;
  RETURN NEW;
END $$;

-- Los que hoy están abiertos sin estar aprobados se cierran (el trigger fuerza isOpen = false).
UPDATE public.businesses SET "isOpen" = false WHERE "isOpen" AND status IS DISTINCT FROM 'active';
