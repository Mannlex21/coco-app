/** Nombre sin acentos y sin signos al inicio («¿Algo más?» → «Algo más?»), para ordenar y agrupar. */
const sortKey = (name: string) =>
	name
		.trim()
		.normalize("NFD")
		.replace(/[̀-ͯ]/g, "")
		.replace(/^[^A-Za-z0-9]+/, "");

/** Inicial para agrupar un nombre: A–Z sin acentos (Ñ cuenta como N); números y otros símbolos van a «#». */
export const initialOf = (name: string) => {
	const c = sortKey(name).charAt(0).toUpperCase();
	return /[A-Z]/.test(c) ? c : "#";
};

/** Ordena por nombre sin distinguir mayúsculas ni acentos, con los números en orden natural y «#» al final. */
export const sortByName = <T>(items: T[], getName: (item: T) => string): T[] =>
	[...items].sort((a, b) => {
		const [x, y] = [getName(a), getName(b)];
		const [ix, iy] = [initialOf(x) === "#", initialOf(y) === "#"];
		if (ix !== iy) return ix ? 1 : -1;
		return sortKey(x).localeCompare(sortKey(y), "es", { sensitivity: "base", numeric: true });
	});

export interface LetterGroup<T> {
	letter: string;
	items: T[];
}

/** Agrupa una lista ya ordenada por la inicial de su nombre. */
export const groupByInitial = <T>(sorted: T[], getName: (item: T) => string): LetterGroup<T>[] => {
	const groups: LetterGroup<T>[] = [];
	for (const item of sorted) {
		const letter = initialOf(getName(item));
		const last = groups[groups.length - 1];
		if (last && last.letter === letter) last.items.push(item);
		else groups.push({ letter, items: [item] });
	}
	return groups;
};

/** Desde cuántos elementos se ofrece la tira de letras: con pocos estorba más de lo que ayuda. */
export const ALPHA_INDEX_MIN_ITEMS = 10;
