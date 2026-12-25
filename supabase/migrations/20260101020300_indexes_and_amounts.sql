-- Atajos para las consultas que más se repiten y que hoy leen la tabla entera. Sirve con las apps ya publicadas.
CREATE INDEX IF NOT EXISTS idx_orders_client ON public.orders (client_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_orders_driver ON public.orders (driver_id, created_at DESC) WHERE driver_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS idx_products_business ON public.products (business_id);
CREATE INDEX IF NOT EXISTS idx_sections_business ON public.sections (business_id);
CREATE INDEX IF NOT EXISTS idx_cross_sell_groups_origin ON public.product_cross_sell_groups (origin_product_id);

-- «NaN» pasa el «>= 0»: un precio así contagiaba el total de los pedidos.
ALTER TABLE public.products ADD CONSTRAINT products_price_is_number CHECK (price <> 'NaN');
ALTER TABLE public.product_variants ADD CONSTRAINT product_variants_price_is_number CHECK (price <> 'NaN');
ALTER TABLE public.modifier_options ADD CONSTRAINT modifier_options_price_is_number CHECK (extra_price <> 'NaN');
