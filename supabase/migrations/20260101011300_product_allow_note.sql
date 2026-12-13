-- Instrucciones especiales por producto: el negocio decide si un producto las admite (se trata como un
-- modificador más). Por defecto apagado: los productos sin extras se agregan directo con el «+».
ALTER TABLE public.products ADD COLUMN IF NOT EXISTS allow_note boolean NOT NULL DEFAULT false;
