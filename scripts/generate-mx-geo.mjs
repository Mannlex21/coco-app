// Genera shared/data/mexicoGeo.ts (estados y municipios) y shared/data/mexicoPostalCodes.json (CP -> estado,
// municipio y colonias) a partir del catálogo SEPOMEX de Correos de México (paquete npm `mx-codigos-postales`, MIT).
// Los datos van dentro de la app: sin API ni internet. Solo hay que volver a correrlo si se quiere actualizar el catálogo:
//   npm i --no-save mx-codigos-postales && node scripts/generate-mx-geo.mjs
import { createRequire } from "node:module";
import { mkdirSync, writeFileSync } from "node:fs";

const require = createRequire(import.meta.url);
const m = require("mx-codigos-postales");
const es = new Intl.Collator("es");

const states = m
	.obtenerEstados()
	.map((e) => ({ clave: e.clave, name: e.nombre, municipalities: [...new Set(m.obtenerMunicipios(e.clave).map((x) => x.nombre))].sort(es.compare) }))
	.sort((a, b) => es.compare(a.name, b.name));
const stateIdx = new Map(states.map((s, i) => [s.clave, i]));

const geo = `// Catálogo de estados y municipios de México (claves oficiales INEGI, vía catálogo SEPOMEX de Correos de México).
// Archivo generado por scripts/generate-mx-geo.mjs: son datos fijos y se guardan dentro de la app para no depender de ninguna API.
export const MX_STATES: ReadonlyArray<readonly [name: string, municipalities: readonly string[]]> = [
${states.map((s) => "\t[" + JSON.stringify(s.name) + ", " + JSON.stringify(s.municipalities) + "],").join("\n")}
];
`;

// CP -> [índice de estado, índice de municipio dentro de su estado, colonias separadas por "|"] (índices de MX_STATES).
const cps = {};
let missing = 0;
for (const s of states) {
	for (const cp of m.getCodigosPostalesPorEstado(s.clave)) {
		const r = m.buscarCodigoPostal(cp);
		const si = stateIdx.get(r.estado.clave);
		const mi = states[si].municipalities.indexOf(r.municipio.nombre);
		if (mi < 0) { missing++; continue; }
		const colonias = [...new Set(r.asentamientos.map((a) => a.nombre.replace(/\|/g, "/")))].sort(es.compare);
		cps[cp] = [si, mi, colonias.join("|")];
	}
}
if (missing) throw new Error(`${missing} códigos postales con municipio fuera del catálogo`);

mkdirSync("shared/data", { recursive: true });
writeFileSync("shared/data/mexicoGeo.ts", geo);
writeFileSync("shared/data/mexicoPostalCodes.json", JSON.stringify(cps));
console.log(`estados=${states.length} cps=${Object.keys(cps).length}`);
