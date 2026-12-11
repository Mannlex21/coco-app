// Genera la migración con el catálogo de municipios (tabla public.mx_municipalities) a partir de
// shared/data/mexicoGeo.ts, para que la base valide las claves "Estado|Municipio" con los mismos nombres que la app.
// Volver a correrlo solo si se regenera mexicoGeo.ts:
//   node scripts/generate-mx-geo-sql.mjs supabase/migrations/<archivo>.sql
import { readFileSync, writeFileSync } from "node:fs";

const out = process.argv[2];
if (!out) throw new Error("Uso: node scripts/generate-mx-geo-sql.mjs <archivo-salida.sql>");

const src = readFileSync(new URL("../shared/data/mexicoGeo.ts", import.meta.url), "utf8");
const body = src.slice(src.indexOf("= [") + 2, src.lastIndexOf("]") + 1).replace(/,\s*\]$/, "]");
const states = JSON.parse(body);

const q = (s) => "'" + s.replace(/'/g, "''") + "'";
const rows = states.flatMap(([state, municipalities]) => municipalities.map((m) => `(${q(state)}, ${q(m)})`));

const sql = `-- Catálogo de municipios de México (mismos nombres que shared/data/mexicoGeo.ts). Archivo generado por
-- scripts/generate-mx-geo-sql.mjs: la base valida con él las claves "Estado|Municipio" del alcance por municipio.
CREATE TABLE IF NOT EXISTS public.mx_municipalities (
  state text NOT NULL,
  municipality text NOT NULL,
  key text GENERATED ALWAYS AS (state || '|' || municipality) STORED,
  PRIMARY KEY (state, municipality),
  UNIQUE (key)
);
ALTER TABLE public.mx_municipalities ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS mx_municipalities_read ON public.mx_municipalities;
CREATE POLICY mx_municipalities_read ON public.mx_municipalities FOR SELECT USING (true);

INSERT INTO public.mx_municipalities (state, municipality) VALUES
${rows.join(",\n")}
ON CONFLICT DO NOTHING;
`;
writeFileSync(out, sql);
console.log(`${rows.length} municipios -> ${out}`);
