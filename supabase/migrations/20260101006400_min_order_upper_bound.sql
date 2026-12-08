-- minOrder solo tenia piso (>= 0): un negocio podia fijar 99,999,999 y volverse imposible de pedir.
-- Tope de 100,000, igual que el limite general de ajustes de plataforma. Datos actuales: maximo 150.
ALTER TABLE public.businesses ADD CONSTRAINT businesses_min_order_max_check CHECK ("minOrder" <= 100000);
