-- NO está en migrations/ a propósito: un `db push` no debe aplicarlo por accidente.
--
-- Cierra la lectura directa de los adeudos del negocio. Las apps y la web anteriores piden `*` sobre `businesses` y
-- dejan de cargar en cuanto esto se aplique. Aplicar SOLO cuando las 4 apps y la web pidan BUSINESS_COLUMNS
-- (shared/core/businessColumns.ts). Entonces: mover a migrations/ con un número nuevo y `supabase db push`.
--
-- Desde ese momento, una columna nueva de `businesses` necesita su `GRANT SELECT (columna)` y entrar en BUSINESS_COLUMNS.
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
