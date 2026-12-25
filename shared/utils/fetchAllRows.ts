// PostgREST entrega como máximo 1000 filas (api.max_rows): para sumar un periodo hay que pedir por bloques.
const PAGE = 1000;

/** Trae todas las filas. `page` debe ordenar de forma estable (terminar en `id`). Con error devuelve lo ya leído. */
export const fetchAllRows = async <T>(
	page: (from: number, to: number) => PromiseLike<{ data: T[] | null; error: { message: string } | null }>,
) => {
	const rows: T[] = [];
	for (let from = 0; ; from += PAGE) {
		const { data, error } = await page(from, from + PAGE - 1);
		rows.push(...(data ?? []));
		if (error || (data?.length ?? 0) < PAGE) return { data: rows, error };
	}
};
