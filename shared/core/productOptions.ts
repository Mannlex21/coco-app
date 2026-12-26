// Venta por unidad, mayoreo y variantes. Lógica pura y compartida: la base calcula lo mismo al crear el
// pedido (order_items_price / order_items_fill_product); si cambias una regla, cámbiala en los dos lados.
import type { PriceTier, Product, ProductVariant, SaleUnit } from "./entities/Product";

export const SALE_UNITS: { value: SaleUnit; label: string }[] = [
	{ value: "piece", label: "Pieza" },
	{ value: "kg", label: "Kilo" },
	{ value: "m", label: "Metro" },
	{ value: "l", label: "Litro" },
];

const SMALL_UNIT: Record<Exclude<SaleUnit, "piece">, [string, number]> = {
	kg: ["g", 1000],
	m: ["cm", 100],
	l: ["ml", 1000],
};

const trim = (n: number) => String(Math.round(n * 1000) / 1000);

/** Cantidad medida: (kg, 0.25) → "250 g"; (m, 1.5) → "1.5 m". "" en productos por pieza. */
export const amountLabel = (unit: SaleUnit, amount: number) => {
	if (unit === "piece") return "";
	const [small, factor] = SMALL_UNIT[unit];
	return amount < 1 ? `${trim(amount * factor)} ${small}` : `${trim(amount)} ${unit}`;
};

/** Precio unitario según la cantidad: el escalón más alto alcanzado (nunca más caro que el precio base). */
export const tierPrice = (price: number, tiers: PriceTier[], quantity: number) => {
	const tier = tiers.filter((t) => t.min <= quantity).sort((a, b) => b.min - a.min)[0];
	return tier ? Math.min(price, tier.price) : price;
};

export const variantLabel = (v: ProductVariant) => [v.value1, v.value2].filter(Boolean).join(" · ");

/** Qué se le pide adjuntar al cliente, o null si nada. */
export const attachmentTitle = (p: Pick<Product, "attachmentKind" | "attachmentLabel">) =>
	p.attachmentKind ? p.attachmentLabel?.trim() || (p.attachmentKind === "prescription" ? "Receta médica" : "Archivo") : null;

/** Nombre del artículo como lo guarda el pedido: "Playera · M · Rojo", "Jamón (250 g)". */
export const itemName = (product: Product, variant?: ProductVariant | null) => {
	const step = amountLabel(product.saleUnit, product.unitStep);
	return `${product.name}${variant ? ` · ${variantLabel(variant)}` : ""}${step ? ` (${step})` : ""}`;
};

export const isVariantOrderable = (v: ProductVariant) => v.isAvailable && (v.stock === null || v.stock > 0);

/** Sin existencias: el producto, o todas sus variantes. */
export const hasNoStock = (product: Product) =>
	product.variants.length > 0
		? !product.variants.some(isVariantOrderable)
		: product.stock !== null && product.stock <= 0;

/** Precio que se muestra en la tienda; `from` cuando hay opciones más caras o el precio es aproximado. */
export const displayPrice = (product: Product) => {
	const prices = product.variants.filter((v) => v.isAvailable).map((v) => v.price ?? product.price);
	const min = prices.length ? Math.min(...prices) : product.price;
	const varies = prices.some((p) => p !== min);
	return { price: min, from: varies || product.priceType === "estimated" };
};

/** Inventario que se manda al guardar: si en el formulario no cambió, no se toca (pisaría las ventas hechas mientras tanto). */
export const stockToSave = (now: number | null, loaded: number | null | undefined) => (now === loaded ? undefined : now);

/** Las variantes sin id que ya están guardadas (un guardado que falló a medias) se actualizan en vez de repetirse. */
export const matchVariantIds = <T extends { id?: string; value1: string; value2?: string | null }>(
	incoming: T[],
	saved: { id: string; value1: string; value2: string | null }[],
): (T & { id?: string })[] => {
	const used = new Set(incoming.map((v) => v.id));
	return incoming.map((v) =>
		v.id ? v : { ...v, id: saved.find((s) => !used.has(s.id) && s.value1 === v.value1 && s.value2 === (v.value2 ?? null))?.id },
	);
};
