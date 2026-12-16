import React, { useEffect, useState } from "react";
import { Text } from "@coco/shared/components/Typography";
import { FontSize, FontWeight } from "@coco/shared/config/theme";
import { useTheme } from "@coco/shared/hooks/useTheme";
import { countOf } from "@coco/shared/utils/plural";
import {
	countPromoTargets,
	createPromotion,
	listBusinesses,
	listUsers,
	type PromotionAudience,
	type PromotionFilter,
} from "@/api/admin";
import { FormModal, type FormField, type FormValues } from "@/components/FormModal";
import { useRunAction } from "@/hooks/useRunAction";

interface Props {
	visible: boolean;
	/** Promoción para un solo negocio o repartidor; sin destino se elige a quién va. */
	target?: { businessId?: string; driverId?: string; name: string };
	onClose: () => void;
	onCreated?: () => void;
}

/** Tipos de promoción y a quién puede aplicar cada uno (los clientes no pagan comisión). */
const KINDS = {
	commission: {
		label: "Descuento en comisión",
		audiences: [
			{ value: "business", label: "Negocios" },
			{ value: "driver", label: "Repartidores" },
			{ value: "all", label: "Ambos" },
		],
	},
};

/** Filtros que piden un número: su campo, valor inicial y explicación. */
const FILTERS = {
	top_rated: { label: "Mejor calificados", field: "Mínimo de reseñas", initial: "5", hint: "Promedio de 4.5 estrellas o más." },
	most_active: { label: "Más activos", field: "Cuántos", initial: "10", hint: "Los que más entregaron en los últimos 30 días (por grupo)." },
	new: { label: "Nuevos", field: "Aprobados en los últimos (días)", initial: "30", hint: "Cuentas recién aprobadas." },
	inactive: { label: "Inactivos", field: "Sin entregas en (días)", initial: "30", hint: "Aprobados sin ninguna entrega en ese tiempo." },
};
type NumericFilter = keyof typeof FILTERS;

const isNumeric = (filter: unknown): filter is NumericFilter => typeof filter === "string" && filter in FILTERS;

// "en-CA" escribe AAAA-MM-DD.
const isoDay = (offset: number) =>
	new Date(Date.now() + offset * 86_400_000).toLocaleDateString("en-CA", { timeZone: "America/Mexico_City" });

/** El servidor entrega de 100 en 100; el buscador necesita la lista completa. */
const every = async <T,>(page: (offset: number) => Promise<T[]>) => {
	const all: T[] = [];
	for (;;) {
		const rows = await page(all.length);
		all.push(...rows);
		if (rows.length < 100) return all;
	}
};

export const PromotionModal = ({ visible, target, onClose, onCreated }: Props) => {
	const { colors } = useTheme();
	const { busy, run } = useRunAction();
	const [query, setQuery] = useState<{ audience: PromotionAudience; filter: NumericFilter; value: number } | null>(null);
	const [count, setCount] = useState<number | null>(null);
	const [people, setPeople] = useState<{ business: { value: string; label: string }[]; driver: { value: string; label: string }[] }>({ business: [], driver: [] });

	// Solo se pide la lista al abrir el formulario general.
	useEffect(() => {
		if (!visible || target) return;
		Promise.all([
			every((offset) => listBusinesses({ status: "active", sort: "recent", limit: 100, offset })),
			every((offset) => listUsers({ role: "driver", status: "active", limit: 100, offset })),
		])
			.then(([businesses, drivers]) =>
				setPeople({
					business: businesses.map((b) => ({ value: b.id, label: b.name })),
					driver: drivers.map((d) => ({ value: d.id, label: d.name ?? d.email ?? d.id })),
				}),
			)
			.catch(() => setPeople({ business: [], driver: [] }));
	}, [visible, target]);

	useEffect(() => {
		setCount(null);
		if (!visible || !query) return;
		let current = true;
		countPromoTargets(query.audience, query.filter, query.value)
			.then((n) => current && setCount(n))
			.catch(() => {});
		return () => {
			current = false;
		};
	}, [visible, query?.audience, query?.filter, query?.value]);

	const onChange = (v: FormValues) => {
		const filter = v.filter;
		const value = isNumeric(filter) ? Number(v[filter]) : 0;
		setQuery(isNumeric(filter) && value >= 1 && value <= 365 ? { audience: v.audience as PromotionAudience, filter, value } : null);
	};

	const fields: FormField[] = [
		...(target
			? []
			: ([
					{ key: "kind", type: "choice", label: "Tipo de promo", initial: "commission", required: true, options: [{ value: "commission", label: KINDS.commission.label }] },
					{ key: "audience", type: "choice", label: "Para", initial: "business", required: true, options: KINDS.commission.audiences },
					{
						key: "filter",
						type: "choice",
						label: "A quiénes",
						initial: "all",
						required: true,
						options: [
							{ value: "all", label: "Todos" },
							{ value: "one", label: "Uno en específico" },
							...Object.entries(FILTERS).map(([value, f]) => ({ value, label: f.label })),
						],
					},
					{ key: "businessId", type: "picker", label: "Negocio", options: people.business, required: true, visibleIf: (v) => v.filter === "one" && v.audience === "business" },
					{ key: "driverId", type: "picker", label: "Repartidor", options: people.driver, required: true, visibleIf: (v) => v.filter === "one" && v.audience === "driver" },
					...Object.entries(FILTERS).map(([key, f]): FormField => ({
						key,
						type: "number",
						label: f.field,
						hint: f.hint,
						initial: f.initial,
						required: true,
						decimals: 0,
						min: 1,
						max: 365,
						visibleIf: (v) => v.filter === key,
					})),
				] satisfies FormField[])),
		{ key: "percent", type: "number", label: "Descuento en la comisión (%)", initial: "100", required: true, decimals: 0, min: 1, max: 100, hint: "100 = sin comisión." },
		{ key: "starts", type: "date", label: "Empieza", initial: isoDay(0), required: true },
		{ key: "ends", type: "date", label: "Termina", initial: isoDay(30), required: true, hint: "Ese día todavía aplica." },
		{ key: "note", type: "text", label: "Nota (opcional)", maxLength: 200 },
	];

	return (
		<FormModal
			visible={visible}
			title="Nueva promoción"
			message={target ? `Solo para ${target.name}. Si hay varias, se aplica la mejor.` : "Las promociones no se suman: se aplica la mejor."}
			confirmText="Crear"
			loading={busy}
			fields={fields}
			onChange={onChange}
			onClose={onClose}
			onSubmit={async (v) => {
				const audience = target ? (target.driverId ? "driver" : "business") : (v.audience as PromotionAudience);
				const filter = target ? "all" : String(v.filter);
				const ok = await run(async () => {
					if (filter === "one" && audience === "all") throw new Error("Para elegir uno, selecciona Negocios o Repartidores.");
					await createPromotion({
						audience,
						percent: Number(v.percent),
						starts: String(v.starts),
						ends: String(v.ends),
						note: String(v.note),
						businessId: target ? target.businessId : filter === "one" && audience === "business" ? String(v.businessId) : undefined,
						driverId: target ? target.driverId : filter === "one" && audience === "driver" ? String(v.driverId) : undefined,
						filter: isNumeric(filter) ? (filter as PromotionFilter) : "all",
						value: isNumeric(filter) ? Number(v[filter]) : undefined,
					});
				});
				if (ok) {
					onClose();
					onCreated?.();
				}
			}}
		>
			{query && count !== null && (
				<Text style={{ color: colors.textPrimaryLight, fontSize: FontSize.md, fontWeight: FontWeight.semibold }}>
					Hoy cumplen el filtro: {countOf(count, "cuenta")}. La lista queda fija al crearla.
				</Text>
			)}
		</FormModal>
	);
};
