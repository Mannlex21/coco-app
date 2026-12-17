import type { ReactElement } from "react";

/**
 * Reparte tarjetas (en su orden) en columnas contiguas de modo que la más pesada pese lo menos posible.
 * El peso es aproximado, en unidades de ~100 px de alto: se busca a qué columna le toca cada tarjeta, no medirla.
 * Se identifica cada tarjeta por su `key`; la que no tenga peso cuenta 1.
 */
export const splitColumns = (cards: ReactElement[], weights: Record<string, number>, columns: number): ReactElement[][] => {
	const w = cards.map((c) => weights[String(c.key)] ?? 1);
	let best: number[] = [];
	let bestMax = Infinity;
	// Cortes posibles: pocas tarjetas y 2-3 columnas, se prueban todos.
	const search = (from: number, left: number, cuts: number[], max: number) => {
		if (max >= bestMax) return;
		if (left === 1) {
			const last = w.slice(from).reduce((a, b) => a + b, 0);
			if (Math.max(max, last) < bestMax) {
				bestMax = Math.max(max, last);
				best = [...cuts, cards.length];
			}
			return;
		}
		let sum = 0;
		for (let end = from + 1; end <= cards.length; end++) {
			sum += w[end - 1];
			search(end, left - 1, [...cuts, end], Math.max(max, sum));
		}
	};
	search(0, columns, [], 0);
	let start = 0;
	return best.map((end) => {
		const part = cards.slice(start, end);
		start = end;
		return part;
	});
};
