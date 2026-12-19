// Zonas de reparto: localidades del INEGI que quedan LEJOS de la cabecera de su municipio (ej. Coamiles, en Tuxpan).
//
// Descarga el catálogo de localidades del INEGI (Catálogo Único de Claves Geoestadísticas, AGEEML, servicio público
// https://gaia.inegi.org.mx/wscatgeo/v2) y decide, para cada municipio, cuáles son «foráneas»: no son la cabecera,
// tienen al menos --min-pop habitantes y están a --min-km o más de la cabecera (distancia en línea recta entre las
// coordenadas que da el INEGI). La cabecera con todas sus colonias es la zona base del municipio y no se lista.
//
// Los datos se guardan dentro de la app (la app nunca consulta el INEGI); solo hay que volver a correr esto cuando el
// INEGI actualice el catálogo. Los nombres de estado y municipio son los de SEPOMEX (shared/data/mexicoGeo.ts), que
// son los de las direcciones y la base: se enlazan por CLAVE INEGI (SEPOMEX usa las mismas claves), no por nombre.
//
// Uso (desde coco-app/):
//   npm i --no-save mx-codigos-postales      # solo para leer las claves de SEPOMEX
//   node scripts/generate-inegi-localities.mjs --only "Nayarit|Tuxpan"     # un municipio: muestra qué sale como foránea
//   node scripts/generate-inegi-localities.mjs --write --sql supabase/migrations/<archivo>.sql [--min-pop 100] [--min-km 4]
//   node scripts/generate-inegi-localities.mjs --coords supabase/migrations/<archivo>.sql   # centro de cada zona (mapa)
//
// --write genera dos archivos: shared/data/mexicoZones.json (Estado|Municipio → nombres de localidades foráneas, para
// las apps) y la migración --sql (tabla public.mx_zones con la zona base de cada municipio y sus foráneas).
import { createRequire } from "node:module";
import { readFileSync, writeFileSync } from "node:fs";

const BASE = "https://gaia.inegi.org.mx/wscatgeo/v2";
const CONCURRENCY = 6;

const args = process.argv.slice(2);
const opt = (name) => {
	const i = args.indexOf(name);
	return i >= 0 ? args[i + 1] : undefined;
};
const only = opt("--only");
const write = args.includes("--write");
const coordsOut = opt("--coords");
const sqlOut = opt("--sql");
const minPop = Number(opt("--min-pop") ?? 100);
const minKm = Number(opt("--min-km") ?? 4);
if (!only && !coordsOut && !(write && sqlOut)) throw new Error('Indica --only "Estado|Municipio" o --write --sql <migración.sql>');

const es = new Intl.Collator("es");
const norm = (s) => s.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().trim();

async function get(path, tries = 4) {
	for (let n = 1; ; n++) {
		try {
			const res = await fetch(`${BASE}${path}`, { headers: { "User-Agent": "coco-catalog-script" }, signal: AbortSignal.timeout(30000) });
			if (!res.ok) throw new Error(`HTTP ${res.status}`);
			return (await res.json()).datos ?? [];
		} catch (e) {
			if (n >= tries) throw new Error(`${path}: ${e.message}`);
			await new Promise((r) => setTimeout(r, 500 * n));
		}
	}
}

/** Ejecuta `fn` sobre cada elemento con a lo más CONCURRENCY peticiones a la vez. */
async function pool(items, fn) {
	const results = new Array(items.length);
	let next = 0;
	await Promise.all(
		Array.from({ length: CONCURRENCY }, async () => {
			while (next < items.length) {
				const i = next++;
				results[i] = await fn(items[i], i);
			}
		}),
	);
	return results;
}

const km = (a, b) => {
	const rad = Math.PI / 180;
	const h = Math.sin(((b.lat - a.lat) * rad) / 2) ** 2 + Math.cos(a.lat * rad) * Math.cos(b.lat * rad) * Math.sin(((b.lng - a.lng) * rad) / 2) ** 2;
	return 12742 * Math.asin(Math.sqrt(h));
};

/** Localidades de un municipio con su distancia a la cabecera; `far` = es zona foránea. */
function analyze(rows, cabCode) {
	const locs = rows
		.filter((l) => l.estatus !== 0)
		.map((l) => ({
			code: l.cve_loc,
			name: l.nomgeo.replace(/\|/g, "/").trim(),
			pop: Number(l.pob_total) || 0,
			lat: parseFloat(l.latitud),
			lng: parseFloat(l.longitud),
		}))
		.map((l) => ({ ...l, hasPos: Number.isFinite(l.lat) && Number.isFinite(l.lng) }));
	// Cabecera: la que marca el INEGI; si no aparece (o sin coordenadas), la más poblada.
	const cab = locs.find((l) => l.code === cabCode && l.hasPos) ?? [...locs].filter((l) => l.hasPos).sort((a, b) => b.pop - a.pop)[0];
	const seen = new Set();
	return locs
		.map((l) => ({ ...l, km: cab && l.hasPos ? km(cab, l) : null, isCab: l === cab }))
		.sort((a, b) => b.pop - a.pop)
		.map((l) => {
			let far = !l.isCab && l.km != null && l.km >= minKm && l.pop >= minPop;
			// Dos localidades con el mismo nombre en un municipio: se queda la más poblada (la clave debe ser única).
			if (far && seen.has(norm(l.name))) far = false;
			if (far) seen.add(norm(l.name));
			return { ...l, far };
		});
}

const states = (await get("/mgee/")).map((s) => ({ cve: s.cve_ent, name: s.nomgeo }));

if (only) {
	const [stateName, munName] = only.split("|");
	const state = states.find((s) => norm(s.name) === norm(stateName));
	if (!state) throw new Error(`Estado no encontrado en el INEGI: ${stateName}. Hay: ${states.map((s) => s.name).join(", ")}`);
	const mun = (await get(`/mgem/${state.cve}`)).find((m) => norm(m.nomgeo) === norm(munName));
	if (!mun) throw new Error(`Municipio no encontrado en ${state.name}: ${munName}`);
	const locs = analyze(await get(`/localidades/${state.cve}/${mun.cve_mun}`), mun.cve_cab);
	console.log(`${state.name} | ${mun.nomgeo} (INEGI ${state.cve}${mun.cve_mun}) — foránea: ≥ ${minKm} km de la cabecera y ≥ ${minPop} hab.`);
	for (const l of locs.slice(0, 60)) {
		const tag = l.isCab ? "CABECERA" : l.far ? "FORÁNEA" : "";
		console.log(`${l.code}  ${l.name.padEnd(34).slice(0, 34)} ${String(l.pop).padStart(7)} hab. ${l.km == null ? "   s/coord" : l.km.toFixed(1).padStart(6) + " km"}  ${tag}`);
	}
	console.log(`\nZonas foráneas: ${locs.filter((l) => l.far).length}${locs.length > 60 ? ` (se muestran las 60 localidades más pobladas de ${locs.length})` : ""}`);
	process.exit(0);
}

// ---- Todo el país ----
const require = createRequire(import.meta.url);
const sepomex = require("mx-codigos-postales");
// Claves INEGI → nombres de SEPOMEX (los de mexicoGeo.ts).
const sepoState = new Map(sepomex.obtenerEstados().map((e) => [e.clave, e]));
const sepoMun = new Map();
for (const e of sepoState.values()) for (const m of sepomex.obtenerMunicipios(e.clave)) sepoMun.set(e.clave + m.clave, m.nombre);

console.log(`Estados: ${states.length}. Pidiendo municipios…`);
const munsByState = await pool(states, (s) => get(`/mgem/${s.cve}`));
const jobs = states.flatMap((s, i) => munsByState[i].map((m) => ({ state: s, mun: m })));
console.log(`Municipios: ${jobs.length}. Pidiendo localidades (varios minutos)…`);
let done = 0;
const analyzed = await pool(jobs, async ({ state, mun }) => {
	const out = analyze(await get(`/localidades/${state.cve}/${mun.cve_mun}`), mun.cve_cab);
	if (++done % 200 === 0) console.log(`  ${done}/${jobs.length}`);
	return out;
});

const geoSrc = readFileSync(new URL("../shared/data/mexicoGeo.ts", import.meta.url), "utf8");
const geo = JSON.parse(geoSrc.slice(geoSrc.indexOf("= [") + 2, geoSrc.lastIndexOf("]") + 1).replace(/,\s*\]$/, "]"));
const geoMuns = new Map(geo.map(([s, ms]) => [s, new Set(ms)]));

const zones = {}; // "Estado|Municipio" → nombres
const rowsSql = [];
const baseCoords = []; // zona base: coordenadas de la cabecera
const farCoords = []; // zonas foráneas: por clave INEGI
let unmatched = 0;
let noCoords = 0;
jobs.forEach(({ state, mun }, i) => {
	const stateName = sepoState.get(state.cve)?.nombre;
	const munName = sepoMun.get(state.cve + mun.cve_mun);
	const far = analyzed[i].filter((l) => l.far);
	noCoords += analyzed[i].filter((l) => !l.hasPos && l.pop >= minPop).length;
	if (!stateName || !munName || !geoMuns.get(stateName)?.has(munName)) {
		if (far.length) console.log(`Sin pareja en SEPOMEX (se omite): ${state.name} | ${mun.nomgeo} (${state.cve}${mun.cve_mun}), ${far.length} foráneas`);
		unmatched++;
		return;
	}
	const key = `${stateName}|${munName}`;
	const at = (l) => `${l.lat.toFixed(6)}, ${l.lng.toFixed(6)}`;
	const cab = analyzed[i].find((l) => l.isCab);
	if (cab) baseCoords.push([key, at(cab)]);
	// Mismo umbral que las zonas (usa los mismos --min-pop y --min-km con que se generó mx_zones).
	for (const l of far) farCoords.push([state.cve + mun.cve_mun + l.code, at(l)]);
	if (!far.length) return;
	zones[key] = far.map((l) => l.name).sort(es.compare);
	for (const l of far) rowsSql.push([key, l.name, state.cve + mun.cve_mun + l.code, l.km.toFixed(1), l.pop]);
});
if (coordsOut) {
	const values = (rows) => rows.map(([k, pos]) => `('${k.replace(/'/g, "''")}', ${pos})`).join(",\n");
	writeFileSync(
		coordsOut,
		`-- Centro de cada zona para el mapa. Generado por scripts/generate-inegi-localities.mjs --coords (INEGI).
UPDATE public.mx_zones z SET center_lat = v.lat, center_lng = v.lng
FROM (VALUES
${values(baseCoords)}
) AS v(key, lat, lng)
WHERE z.locality IS NULL AND z.municipality_key = v.key;

UPDATE public.mx_zones z SET center_lat = v.lat, center_lng = v.lng
FROM (VALUES
${values(farCoords)}
) AS v(code, lat, lng)
WHERE z.inegi_code = v.code;
`,
	);
	console.log(`Centros: ${baseCoords.length} cabeceras y ${farCoords.length} localidades → ${coordsOut}`);
	if (!write) process.exit(0);
}

rowsSql.sort((a, b) => es.compare(a[0], b[0]) || es.compare(a[1], b[1]));

writeFileSync(
	new URL("../shared/data/mexicoZones.json", import.meta.url),
	JSON.stringify(Object.fromEntries(Object.entries(zones).sort(([a], [b]) => es.compare(a, b)))),
);

const q = (s) => "'" + String(s).replace(/'/g, "''") + "'";
const sql = `-- Zonas de reparto 1/2: catálogo public.mx_zones. Archivo generado por scripts/generate-inegi-localities.mjs
-- (localidades del INEGI a ${minKm} km o más de la cabecera de su municipio y con ${minPop} habitantes o más).
--
-- Una ZONA es la unidad del alcance y de las tarifas. Cada municipio tiene su zona base (su cabecera con todas sus
-- colonias, clave "Estado|Municipio", igual que antes) y, si las tiene, zonas foráneas con clave
-- "Estado|Municipio|Localidad" (ej. Nayarit|Tuxpan|Coamiles). Los nombres son los de shared/data/mexicoGeo.ts.
-- Reversible: DROP TABLE public.mx_zones (después de restaurar las llaves foráneas, ver la migración 2/2).
CREATE TABLE IF NOT EXISTS public.mx_zones (
  municipality_key text NOT NULL REFERENCES public.mx_municipalities(key),
  -- NULL = zona base del municipio.
  locality text,
  key text GENERATED ALWAYS AS (municipality_key || coalesce('|' || locality, '')) STORED,
  -- Clave INEGI de 9 dígitos (estado, municipio, localidad); NULL en las zonas base.
  inegi_code text,
  distance_km numeric(6,1),
  population integer,
  UNIQUE (key),
  CONSTRAINT mx_zones_locality_check CHECK (locality IS NULL OR (btrim(locality) <> '' AND position('|' in locality) = 0))
);
CREATE INDEX IF NOT EXISTS mx_zones_municipality_idx ON public.mx_zones (municipality_key);
ALTER TABLE public.mx_zones ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS mx_zones_read ON public.mx_zones;
CREATE POLICY mx_zones_read ON public.mx_zones FOR SELECT USING (true);

-- Zona base de cada municipio.
INSERT INTO public.mx_zones (municipality_key)
SELECT m.key FROM public.mx_municipalities m
WHERE NOT EXISTS (SELECT 1 FROM public.mx_zones z WHERE z.municipality_key = m.key AND z.locality IS NULL);

-- Zonas foráneas.
INSERT INTO public.mx_zones (municipality_key, locality, inegi_code, distance_km, population) VALUES
${rowsSql.map((r) => `(${q(r[0])}, ${q(r[1])}, ${q(r[2])}, ${r[3]}, ${r[4]})`).join(",\n")}
ON CONFLICT (key) DO NOTHING;
`;
writeFileSync(sqlOut, sql);

console.log(`Listo: ${rowsSql.length} zonas foráneas en ${Object.keys(zones).length} municipios → shared/data/mexicoZones.json y ${sqlOut}`);
console.log(`Municipios INEGI sin pareja en SEPOMEX: ${unmatched}. Localidades sin coordenadas (≥ ${minPop} hab.): ${noCoords}.`);
