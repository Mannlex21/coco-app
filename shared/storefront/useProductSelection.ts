import { useMemo, useState } from "react";
import type { CatalogProduct } from "./useBusinessCatalog";

/** Lo que elige el cliente en la página de un producto: opciones por grupo y nota. La cantidad la lleva quien agrega al carrito. */
export const useProductSelection = (product: CatalogProduct | null) => {
	const [picked, setPicked] = useState<Record<string, string[]>>({});
	const [note, setNote] = useState("");

	const toggle = (groupId: string, optionId: string, max: number) =>
		setPicked((prev) => {
			const current = prev[groupId] ?? [];
			if (current.includes(optionId)) return { ...prev, [groupId]: current.filter((id) => id !== optionId) };
			// Con máximo 1 la opción se comporta como radio.
			if (max === 1) return { ...prev, [groupId]: [optionId] };
			if (current.length >= max) return prev;
			return { ...prev, [groupId]: [...current, optionId] };
		});

	const modifiers = useMemo(
		() =>
			(product?.groups ?? []).flatMap((g) =>
				g.choices
					.filter((c) => (picked[g.id] ?? []).includes(c.id))
					.map((c) => ({ name: c.name, price: c.extraPrice ?? 0 })),
			),
		[product, picked],
	);

	/** Primer grupo obligatorio al que aún le faltan opciones. */
	const missing = product?.groups.find((g) => (picked[g.id]?.length ?? 0) < g.minSelectable);

	return { picked, toggle, note, setNote, modifiers, missing };
};

export type ProductSelection = ReturnType<typeof useProductSelection>;
