-- Las horas de los avisos (bandeja y push) se escriben "DD/MM 4:00 pm", como en las apps.
-- Se reescribe solo el formato en las funciones vigentes; CREATE OR REPLACE conserva permisos y triggers.
DO $$
DECLARE
  f record;
BEGIN
  FOR f IN
    SELECT p.oid FROM pg_proc p
    WHERE p.pronamespace = 'public'::regnamespace AND p.prosrc LIKE '%DD/MM HH24:MI%'
  LOOP
    EXECUTE replace(pg_get_functiondef(f.oid), 'DD/MM HH24:MI', 'DD/MM FMHH12:MI am');
  END LOOP;
END $$;
