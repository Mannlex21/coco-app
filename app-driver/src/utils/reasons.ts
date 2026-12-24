/** Motivos de «Soltar pedido» y «Reportar un problema», en el detalle y en «Mi ruta». */
export const RELEASE_REASONS = [
	{ id: "emergency", label: "Tuve una emergencia" },
	{ id: "vehicle", label: "Problema con mi vehículo" },
	{ id: "too_far", label: "Queda muy lejos" },
	{ id: "other", label: "Otro motivo" },
];
export const RELEASE_LABELS = Object.fromEntries(RELEASE_REASONS.map((r) => [r.id, r.label]));

export const PROBLEM_KINDS = [
	{ id: "client_unreachable", label: "El cliente no contesta" },
	{ id: "wrong_address", label: "La dirección no existe o es incorrecta" },
	{ id: "business_delay", label: "El pedido no está listo en el negocio" },
	{ id: "other", label: "Otro problema" },
] as const;
