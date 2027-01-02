// Reordenar por lista: el nuevo orden se guarda como posiciones 1..n. No depende de que las
// posiciones actuales sean consecutivas ni únicas (huecos tras borrar, duplicados de datos viejos).

// Devuelve una copia de `list` con el elemento de `from` puesto en `to`.
export const moveItem = <T>(list: T[], from: number, to: number): T[] => {
	const next = [...list];
	const [item] = next.splice(from, 1);
	next.splice(to, 0, item);
	return next;
};

// Solo las filas cuya posición cambia, para no escribir de más.
export const positionChanges = (
	ordered: { id: string; position: number | null }[],
): { id: string; position: number }[] =>
	ordered
		.map((item, index) => ({ id: item.id, position: index + 1, was: item.position }))
		.filter((row) => row.was !== row.position)
		.map(({ id, position }) => ({ id, position }));

// Productos de una seccion en su orden (product_sections.position), sin filas huerfanas.
export const sectionProducts = <T>(
	rows: { position?: number | null; products: T | null }[] | null | undefined,
): T[] =>
	[...(rows ?? [])]
		.sort((a, b) => (a.position ?? 0) - (b.position ?? 0))
		.map((row) => row.products)
		.filter((p): p is T => p !== null && p !== undefined);

/** Lugar donde quedaría lo arrastrado: celdas iguales de `width` x `height`, en `columns` columnas. */
export const dragTarget = (from: number, dx: number, dy: number, width: number, height: number, columns: number, count: number) => {
	const column = Math.max(0, Math.min(columns - 1, (from % columns) + (columns > 1 ? Math.round(dx / (width || 1)) : 0)));
	const row = Math.floor(from / columns) + Math.round(dy / (height || 1));
	return Math.max(0, Math.min(count - 1, row * columns + column));
};

/** Cuántas columnas y renglones se corre el elemento `i` para abrir hueco mientras `from` va hacia `to`. */
export const dragShift = (i: number, from: number, to: number, columns: number) => {
	const next = i > from && i <= to ? i - 1 : i < from && i >= to ? i + 1 : i;
	return { columns: (next % columns) - (i % columns), rows: Math.floor(next / columns) - Math.floor(i / columns) };
};
