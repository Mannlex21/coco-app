-- Quita la automatización de pruebas (20260101012100): aceptaba y entregaba sola los pedidos de un negocio,
-- suplantando usuarios. No debe existir al abrir al público.
SELECT cron.unschedule(jobid) FROM cron.job WHERE jobname = 'qa-auto-abarrotes';

DO $do$
DECLARE
  fn record;
BEGIN
  FOR fn IN SELECT p.oid::regprocedure AS sig FROM pg_proc p
    WHERE p.pronamespace = 'public'::regnamespace AND p.proname LIKE 'qa\_auto\_flow%'
  LOOP
    EXECUTE 'DROP FUNCTION ' || fn.sig;
  END LOOP;
END $do$;

DROP TABLE IF EXISTS public.qa_auto_flow_orders, public.qa_auto_flow_log, public.qa_auto_flow;

NOTIFY pgrst, 'reload schema';
