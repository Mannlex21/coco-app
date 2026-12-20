-- El admin puede apagar el pago del adeudo con tarjeta (la comisión de esos pagos la asume Coco).
INSERT INTO public.platform_settings (key, value, description, label, kind, min_value, max_value) VALUES
  ('billing_card', 1, 'Encendido: negocios y repartidores pueden pagar su adeudo con tarjeta', 'Adeudo con tarjeta', 'bool', 0, 1)
ON CONFLICT (key) DO NOTHING;
