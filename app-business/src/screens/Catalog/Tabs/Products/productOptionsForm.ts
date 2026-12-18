// Estado del formulario para venta por unidad, mayoreo, variantes, fotos extra, encargos y adjuntos.
import type { AttachmentCount, Product, SaleUnit } from "@coco/shared/core/entities/Product";
import { attachmentTitle } from "@coco/shared/core/productOptions";
import type { ProductOptionsInput } from "@coco/shared/hooks/supabase/useProduct";

export interface TierRow {
	min: string;
	price: string;
}

export interface VariantRow {
	id?: string;
	value1: string;
	value2: string | null;
	price: string;
	stock: string;
	isAvailable: boolean;
	imageUrl?: string;
}

export interface OptionsForm {
	saleUnit: SaleUnit;
	unitStep: string;
	tiers: TierRow[];
	hasVariants: boolean;
	name1: string;
	values1: string;
	name2: string;
	values2: string;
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
	unitStep: "1",
	tiers: [],
	hasVariants: false,
	name1: "Talla",
	values1: "",
	name2: "Color",
	values2: "",
	variants: [],
	extraImages: [],
	leadTimeHours: "",
	asksFile: false,
	attachmentLabel: "",
	attachmentRequired: true,
	attachmentCount: "manual",
};

export const MAX_VARIANTS = 40;

const splitValues = (text: string) => [...new Set(text.split(",").map((v) => v.trim().slice(0, 30)).filter(Boolean))];

/** Todas las combinaciones de los valores escritos, conservando lo ya capturado en cada una. */
export const buildVariants = (form: OptionsForm): VariantRow[] => {
	const first = splitValues(form.values1);
	const second = splitValues(form.values2);
	const combos = first.flatMap((value1) => (second.length ? second : [null]).map((value2) => ({ value1, value2 })));
	return combos.slice(0, MAX_VARIANTS).map(
		(c) =>
			form.variants.find((v) => v.value1 === c.value1 && v.value2 === c.value2) ?? {
				...c,
				price: "",
				stock: "",
				isAvailable: true,
				// La foto va por el último atributo (el color): la combinación nueva hereda la de su valor.
				imageUrl: form.variants.find((v) => (c.value2 ? v.value2 === c.value2 : v.value1 === c.value1))?.imageUrl,
			},
	);
};

export const optionsFromProduct = (p: Product): OptionsForm => {
	const unique = (values: (string | null)[]) => [...new Set(values.filter(Boolean))].join(", ");
	return {
		saleUnit: p.saleUnit,
		unitStep: String(p.unitStep),
		tiers: p.priceTiers.map((t) => ({ min: String(t.min), price: String(t.price) })),
		hasVariants: p.variants.length > 0,
		name1: p.variantNames[0] ?? "Talla",
		values1: unique(p.variants.map((v) => v.value1)),
		name2: p.variantNames[1] ?? (p.variants.length ? "" : "Color"),
		values2: unique(p.variants.map((v) => v.value2)),
		variants: p.variants.map((v) => ({
			id: v.id,
			value1: v.value1,
			value2: v.value2,
			price: v.price?.toString() ?? "",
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
	};
};

/** Aviso si algo de las opciones no se puede guardar. */
export const optionsProblem = (form: OptionsForm, price: number): string | null => {
	const step = Number(form.unitStep);
	if (form.saleUnit !== "piece" && !(step > 0 && step <= 100)) return "Indica en qué cantidad se vende (mayor que 0).";
	for (const t of form.tiers) {
		if (!(Number(t.min) >= 2) || t.price === "") return "En mayoreo, cada escalón pide cantidad (2 o más) y precio.";
		if (Number(t.price) >= price) return "El precio de mayoreo debe ser menor que el precio normal.";
	}
	if (form.hasVariants) {
		const tooLong = `${form.values1},${form.values2}`.split(",").some((v) => v.trim().length > 30);
		if (tooLong) return "Cada valor de variante admite hasta 30 caracteres.";
		if (!form.name1.trim() || buildVariants(form).length === 0) return "Escribe el nombre y los valores de las variantes.";
		if (splitValues(form.values2).length > 0 && !form.name2.trim()) return "Ponle nombre al segundo atributo.";
	}
	const lead = Number(form.leadTimeHours);
	if (form.leadTimeHours && !(lead >= 1 && lead <= 720)) return "La anticipación va de 1 a 720 horas.";
	if (form.asksFile && !form.attachmentLabel.trim()) return "Escribe qué debe adjuntar el cliente.";
	return null;
};

/** Lo que se guarda. Un servicio no lleva nada de esto. */
export const toOptionsInput = (form: OptionsForm, isService: boolean): ProductOptionsInput => {
	const active = !isService && form.hasVariants;
	const variants = active ? buildVariants(form) : [];
	const hasSecond = variants.some((v) => v.value2);
	const unit = isService ? "piece" : form.saleUnit;
	return {
		saleUnit: unit,
		unitStep: unit === "piece" ? 1 : Number(form.unitStep),
		priceTiers: isService ? [] : form.tiers.map((t) => ({ min: Number(t.min), price: Number(t.price) })),
		variantNames: active ? [form.name1.trim(), ...(hasSecond ? [form.name2.trim()] : [])] : [],
		variants: variants.map((v, position) => ({
			id: v.id,
			value1: v.value1,
			value2: v.value2,
			price: v.price === "" ? null : Number(v.price),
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
