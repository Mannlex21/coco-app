import { useMemo, useState } from "react";
import type { CartItemModifier } from "@coco/shared/hooks/useAppStore";
import { isVariantOrderable } from "@coco/shared/core/productOptions";
import type { CatalogProduct } from "./useBusinessCatalog";

/** Lo que ya traía una línea del carrito al editarla. */
export interface InitialSelection {
	modifiers: CartItemModifier[];
	note: string;
	variantId?: string;
}

/** Opciones elegidas por grupo según los extras guardados en una línea (por id; en carritos viejos, por nombre). */
const pickedFrom = (product: CatalogProduct, modifiers: CartItemModifier[]) => {
	const picked: Record<string, string[]> = {};
	for (const g of product.groups) {
		const ids = g.choices
			.filter((c) => modifiers.some((m) => (!m.groupId || m.groupId === g.id) && (m.optionId ? m.optionId === c.id : m.name === c.name)))
			.map((c) => c.id);
		if (ids.length) picked[g.id] = ids;
	}
	return picked;
};

/**
 * Lo que elige el cliente en la página de un producto: opciones por grupo y nota. La cantidad la lleva quien agrega
 * al carrito. Con `initial` (editar una línea del carrito) arranca con lo que ya tenía.
 */
export const useProductSelection = (product: CatalogProduct | null, initial?: InitialSelection) => {
	// null = sin tocar: se derivan de `initial` cuando el producto ya cargó.
	const [touched, setTouched] = useState<Record<string, string[]> | null>(null);
	const [typedNote, setNote] = useState<string | null>(null);
	const note = typedNote ?? initial?.note ?? "";
	const picked = useMemo(
		() => touched ?? (product && initial ? pickedFrom(product, initial.modifiers) : {}),
		[touched, product, initial],
	);

	const toggle = (groupId: string, optionId: string, max: number) => {
		const current = picked[groupId] ?? [];
		if (current.includes(optionId)) return setTouched({ ...picked, [groupId]: current.filter((id) => id !== optionId) });
		// Con máximo 1 la opción se comporta como radio.
		if (max === 1) return setTouched({ ...picked, [groupId]: [optionId] });
		if (current.length >= max) return;
		setTouched({ ...picked, [groupId]: [...current, optionId] });
	};

	const modifiers = useMemo<CartItemModifier[]>(
		() =>
			(product?.groups ?? []).flatMap((g) =>
				g.choices
					.filter((c) => (picked[g.id] ?? []).includes(c.id))
					.map((c) => ({ optionId: c.id, groupId: g.id, name: c.name, price: c.extraPrice ?? 0 })),
			),
		[product, picked],
	);

	// Variante: un valor por atributo (talla, color). Se completa al elegirlos todos.
	const [chosenValues, setChosenValues] = useState<(string | null)[] | null>(null);
	const initialVariant = product?.variants.find((v) => v.id === initial?.variantId);
	const values = chosenValues ?? (initialVariant ? [initialVariant.value1, initialVariant.value2] : []);
	const setValue = (index: number, value: string) => {
		const next = [values[0] ?? null, values[1] ?? null];
		next[index] = value;
		setChosenValues(next);
	};
	const variant =
		product?.variants.find((v) => v.value1 === values[0] && (v.value2 ?? null) === (values[1] ?? null)) ?? null;
	/** Aviso si falta elegir la variante o la elegida ya no hay. */
	const variantProblem = !product?.variants.length
		? null
		: !variant
			? `Elige ${product.variantNames.join(" y ").toLowerCase() || "una opción"}`
			: isVariantOrderable(variant)
				? null
				: "Esa combinación está agotada";

	/** Primer grupo obligatorio al que aún le faltan opciones. */
	const missing = product?.groups.find((g) => (picked[g.id]?.length ?? 0) < g.minSelectable);

	return { picked, toggle, note, setNote, modifiers, missing, values, setValue, variant, variantProblem };
};

export type ProductSelection = ReturnType<typeof useProductSelection>;
