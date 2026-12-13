import type { Choice } from "@coco/shared/components/ChoiceSheet";

export type CashProblemKind = "amount_differs" | "no_cash" | "other";

/** Motivos para reportar un problema con el efectivo de una entrega (lo revisa el administrador). */
export const cashProblemChoices = (who: "driver" | "business"): Choice[] => [
	{ id: "amount_differs", label: "El monto no coincide" },
	{
		id: "no_cash",
		label:
			who === "driver"
				? "El negocio dice que no le entregué el efectivo"
				: "El repartidor no me entregó el efectivo",
	},
	{ id: "other", label: "Otro problema" },
];
