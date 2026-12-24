-- Cierra la lectura de adeudos: nadie con sesión (ni anónimo) lee weeklyDebt, paymentDeadline ni lastPaymentDate
-- directamente; el dueño los ve por sus RPC y el admin por las suyas. Las apps piden BUSINESS_COLUMNS, nunca `*`.
-- Una columna nueva en `businesses` necesita su GRANT SELECT y entrar en BUSINESS_COLUMNS.
DO $$
DECLARE cols text;
BEGIN
  SELECT string_agg(quote_ident(column_name), ', ' ORDER BY ordinal_position) INTO cols
  FROM information_schema.columns
  WHERE table_schema = 'public' AND table_name = 'businesses'
    AND column_name NOT IN ('weeklyDebt', 'paymentDeadline', 'lastPaymentDate');
  REVOKE SELECT ON public.businesses FROM anon, authenticated;
  EXECUTE format('GRANT SELECT (%s) ON public.businesses TO anon, authenticated', cols);
END $$;
