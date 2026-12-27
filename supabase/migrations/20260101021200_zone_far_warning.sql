-- Distancia a partir de la cual, al agregar una zona, se avisa al negocio o repartidor de las consecuencias de cancelar.
-- Reversible: DELETE FROM public.platform_settings WHERE key = 'zone_warn_km';
INSERT INTO public.platform_settings (key, value, description, label, kind, min_value, max_value) VALUES
  ('zone_warn_km', 10, 'Avisa al agregar una zona a más de estos kilómetros (0 = sin aviso)',
   'Aviso de zona lejana', 'int', 0, 500)
ON CONFLICT (key) DO NOTHING;
