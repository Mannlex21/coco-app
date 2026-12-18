import type { ReactElement } from "react";

/**
 * Parte una lista de pesos (en orden) en columnas contiguas de modo que la más pesada pese lo menos posible.
 * Devuelve el índice donde termina cada columna. El peso es aproximado, en unidades de ~100 px de alto.
 */
export const splitWeights = (weights: number[], columns: number): number[] => {
	let best: number[] = [];
	let bestMax = Infinity;
	// Pocas piezas y 2-3 columnas: se prueban todos los cortes.
	const search = (from: number, left: number, cuts: number[], max: number) => {
		if (max >= bestMax) return;
		if (left === 1) {
			const last = weights.slice(from).reduce((a, b) => a + b, 0);
			if (Math.max(max, last) < bestMax) {
				bestMax = Math.max(max, last);
				best = [...cuts, weights.length];
			}
			return;
		}
		let sum = 0;
		for (let end = from + 1; end <= weights.length; end++) {
			sum += weights[end - 1];
			search(end, left - 1, [...cuts, end], Math.max(max, sum));
		}
	};
	search(0, columns, [], 0);
	return best;
};

/** Reparte tarjetas en columnas contiguas según su peso, que se busca por `key` (la que no tenga cuenta 1). */
export const splitColumns = (cards: ReactElement[], weights: Record<string, number>, columns: number): ReactElement[][] => {
	let start = 0;
	return splitWeights(cards.map((c) => weights[String(c.key)] ?? 1), columns).map((end) => {
		const part = cards.slice(start, end);
		start = end;
		return part;
	});
};
