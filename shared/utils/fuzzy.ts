import { plain } from "@coco/shared/utils/text";

/** Por debajo de este parecido (0 a 1) un texto ya no cuenta como coincidencia. Igual que en la base (`search_businesses_and_products`). */
export const FUZZY_MIN = 0.4;

const words = (s: string) => s.split(/[^a-z0-9]+/).filter(Boolean);

/** Tríadas de letras de cada palabra, con el relleno de pg_trgm: dos espacios antes y uno después. */
const trigrams = (parts: string[]) => {
	const out = new Set<string>();
	for (const w of parts) {
		const padded = `  ${w} `;
		for (let i = 0; i + 3 <= padded.length; i++) out.add(padded.slice(i, i + 3));
	}
	return out;
};

/**
 * Qué tanto se parece lo escrito a un texto, de 0 a 1, sin distinguir acentos ni mayúsculas y tolerando errores de dedo.
 * 1 si el texto empieza con lo escrito, 0.9 si lo contiene; si no, el parecido con la palabra (o palabras seguidas) que más se le acerca.
 * Con menos de 3 letras solo cuenta lo que contiene. Es la misma idea que `fuzzy_score` en la base, para listas que ya están en el teléfono.
 */
export const fuzzyScore = (term: string, text: string | null | undefined): number => {
	const t = plain(term);
	const x = plain(text ?? "");
	if (!t || !x) return 0;
	const at = x.indexOf(t);
	if (at === 0) return 1;
	if (at > 0) return 0.9;
	if (t.length < 3) return 0;

	const wanted = trigrams(words(t));
	const parts = words(x);
	const size = words(t).length;
	let best = 0;
	for (let from = 0; from < parts.length; from++) {
		for (let take = size; take <= size + 1 && from + take <= parts.length; take++) {
			const window = trigrams(parts.slice(from, from + take));
			let shared = 0;
			wanted.forEach((g) => window.has(g) && shared++);
			best = Math.max(best, shared / (wanted.size + window.size - shared));
		}
	}
	return best;
};

/** El mejor parecido entre lo escrito y varios textos (nombre, descripción…). */
export const fuzzyBest = (term: string, ...texts: (string | null | undefined)[]) =>
	Math.max(0, ...texts.map((x) => fuzzyScore(term, x)));

/** ¿Alguno de los textos se parece lo bastante a lo escrito? */
export const fuzzyMatches = (term: string, ...texts: (string | null | undefined)[]) => fuzzyBest(term, ...texts) >= FUZZY_MIN;
