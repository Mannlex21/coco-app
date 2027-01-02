// Estado del formulario para venta por unidad, mayoreo, variantes, fotos extra, encargos y adjuntos.
import type { AttachmentCount, Product, SaleUnit } from "@coco/shared/core/entities/Product";
import { amountLabel, attachmentTitle, priceFactor, roundMoney, variantLabel } from "@coco/shared/core/productOptions";
import type { ProductOptionsInput } from "@coco/shared/hooks/supabase/useProduct";
import { parseAmount } from "@coco/shared/utils/numberInput";

export interface TierRow {
	min: string;
	price: string;
}

// Cada variante es un artículo propio: nombre, foto (una sola), precio e inventario opcionales.
export interface VariantRow {
	id?: string; // id de la base; las nuevas (producto sin guardar) llevan un id temporal "tmp-…"
	name: string;
	price: string; // "" = el del producto
	stock: string; // "" = sin control de inventario
	isAvailable: boolean;
	imageUrl?: string;
}

export interface OptionsForm {
	saleUnit: SaleUnit;
	isAlcohol: boolean;
	unitStep: string;
	tiers: TierRow[];
	variants: VariantRow[];
	extraImages: string[];
	leadTimeHours: string;
	asksFile: boolean;
	attachmentLabel: string;
	attachmentRequired: boolean;
	attachmentCount: AttachmentCount;
}

export const emptyOptions: OptionsForm = {
	saleUnit: "piece",
	isAlcohol: false,
	unitStep: "1",
	tiers: [],
	variants: [],
	extraImages: [],
	leadTimeHours: "",
	asksFile: false,
	attachmentLabel: "",
	attachmentRequired: true,
	attachmentCount: "manual",
};

export const MAX_VARIANTS = 10;

/** id temporal de una variante nueva (su producto todavía no tiene id): se quita al guardar. */
export const isTempVariantId = (id?: string) => !!id && id.startsWith("tmp-");

// En el formulario los precios van por kilo, litro o metro (pasos menores de 1); la base los guarda por paso.
export const formPrice = (stored: number | null | undefined, unit: SaleUnit, step: number) =>
	stored == null ? "" : String(roundMoney(stored / priceFactor(unit, step)));

export const storedPrice = (text: string, unit: SaleUnit, step: number) => roundMoney(parseAmount(text) * priceFactor(unit, step));

/** De qué cantidad es el precio que se teclea: "1 kg", "2 kg"… ("" por pieza). */
export const priceUnitLabel = (unit: SaleUnit, step: number) => amountLabel(unit, priceFactor(unit, step) === 1 ? step : 1);

export const optionsFromProduct = (p: Product): OptionsForm => ({
	saleUnit: p.saleUnit,
	isAlcohol: !!p.isAlcohol,
	unitStep: String(p.unitStep),
	tiers: p.priceTiers.map((t) => ({ min: String(t.min), price: formPrice(t.price, p.saleUnit, p.unitStep) })),
	variants: p.variants.map((v) => ({
		id: v.id,
		name: variantLabel(v),
		price: formPrice(v.price, p.saleUnit, p.unitStep),
		stock: v.stock?.toString() ?? "",
		isAvailable: v.isAvailable,
		imageUrl: v.imageUrl,
	})),
	extraImages: p.extraImages,
	leadTimeHours: p.leadTimeHours?.toString() ?? "",
	asksFile: !!p.attachmentKind,
	attachmentLabel: attachmentTitle(p) ?? "",
	attachmentRequired: p.attachmentRequired,
	attachmentCount: p.attachmentCount,
});

/** Aviso si algo de las opciones no se puede guardar. */
export const optionsProblem = (form: OptionsForm, price: number): string | null => {
	const step = Number(form.unitStep);
	if (form.saleUnit !== "piece" && !(step > 0 && step <= 100)) return "Indica en qué cantidad se vende (mayor que 0).";
	for (const t of form.tiers) {
		if (!(Number(t.min) >= 2) || t.price === "") return "En mayoreo, cada escalón pide cantidad (2 o más) y precio.";
		if (!(parseAmount(t.price) >= 0)) return "Escribe un precio de mayoreo válido.";
		if (parseAmount(t.price) >= price) return "El precio de mayoreo debe ser menor que el precio normal.";
	}
	if (form.variants.length > MAX_VARIANTS) return `Máximo ${MAX_VARIANTS} variantes por producto.`;
	if (form.variants.length > 0) {
		if (form.variants.some((v) => !v.name.trim())) return "Cada variante necesita un nombre.";
		const names = form.variants.map((v) => v.name.trim().toLowerCase());
		if (new Set(names).size !== names.length) return "Hay dos variantes con el mismo nombre.";
	}
	const lead = Number(form.leadTimeHours);
	if (form.leadTimeHours && !(lead >= 1 && lead <= 720)) return "La anticipación va de 1 a 720 horas.";
	if (form.asksFile && !form.attachmentLabel.trim()) return "Escribe qué debe adjuntar el cliente.";
	return null;
};

/** Lo que se guarda. Un servicio no lleva nada de esto. */
export const toOptionsInput = (form: OptionsForm, isService: boolean): ProductOptionsInput => {
	const variants = !isService ? form.variants : [];
	const unit = isService ? "piece" : form.saleUnit;
	const step = unit === "piece" ? 1 : Number(form.unitStep);
	return {
		saleUnit: unit,
		isAlcohol: !isService && form.isAlcohol,
		unitStep: step,
		priceTiers: isService ? [] : form.tiers.map((t) => ({ min: Number(t.min), price: storedPrice(t.price, unit, step) })),
		// Un solo "atributo" (el nombre de cada variante): la tienda lo muestra como una lista de opciones.
		variantNames: variants.length ? ["Variante"] : [],
		variants: variants.map((v, position) => ({
			id: isTempVariantId(v.id) ? undefined : v.id,
			value1: v.name.trim(),
			value2: null,
			price: v.price === "" ? null : storedPrice(v.price, unit, step),
			stock: v.stock === "" ? null : Number(v.stock),
			isAvailable: v.isAvailable,
			imageUrl: v.imageUrl,
			position,
		})),
		extraImages: form.extraImages,
		leadTimeHours: isService || !form.leadTimeHours ? null : Number(form.leadTimeHours),
		attachmentKind: !isService && form.asksFile ? "file" : null,
		attachmentLabel: !isService && form.asksFile ? form.attachmentLabel.trim() : null,
		attachmentRequired: form.attachmentRequired,
		attachmentCount: !isService && form.asksFile ? form.attachmentCount : "manual",
	};
};

export type ProductOption =
	| "variants" | "modifiers" | "allowNote" | "stock" | "unit" | "tiers" | "lead" | "file"
	| "maxPerOrder" | "compareAt" | "tags" | "calories" | "priceType" | "photos" | "showImage";

const FOOD: ProductOption[] = ["variants", "modifiers", "allowNote"];
const BY_WEIGHT: ProductOption[] = ["unit", "stock", "allowNote"];
const MADE_TO_ORDER: ProductOption[] = ["lead", "variants", "allowNote"];
const RECOMMENDED: Record<string, ProductOption[]> = {
	food: FOOD, fast_food: FOOD, cafe: FOOD, icecream: FOOD, snacks: FOOD, tortilla: FOOD,
	butcher: BY_WEIGHT, poultry: BY_WEIGHT, seafood: BY_WEIGHT, produce: BY_WEIGHT, dairy: BY_WEIGHT,
	bakery: MADE_TO_ORDER, florist: MADE_TO_ORDER, gifts: MADE_TO_ORDER,
	stationery: ["file", "tiers", "lead"],
	water: ["variants", "stock", "maxPerOrder"],
	candy: ["unit", "tiers", "stock"],
	grocery: ["stock", "unit", "maxPerOrder"],
	pharmacy: ["stock", "maxPerOrder", "compareAt"],
	hardware: ["unit", "tiers", "stock"],
	fabrics: ["unit", "variants", "stock"],
	paint: ["variants", "unit", "stock"],
	furniture: ["variants", "lead", "compareAt"],
	home_improvement: ["variants", "unit", "lead"],
	auto_parts: ["variants", "stock", "allowNote"],
};

/** Las tres opciones que van arriba según el giro (ropa y tiendas: variantes, inventario y oferta); ninguna otra se bloquea. */
export const recommendedOptions = (category: string | undefined): ProductOption[] =>
	RECOMMENDED[category ?? ""] ?? ["variants", "stock", "compareAt"];
