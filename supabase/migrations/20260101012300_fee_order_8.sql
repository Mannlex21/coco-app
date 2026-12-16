-- Cuota por pedido que paga el negocio: fija, de $5 a $8 MXN (decision del dueno, 15-Dic-2026).
UPDATE public.platform_settings SET value = 8 WHERE key = 'fee_order_fixed';
