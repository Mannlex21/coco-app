import type { ComponentProps } from "react";
import type { Ionicons } from "@expo/vector-icons";
import type { ErrandPayment, ErrandType } from "@coco/shared/core/entities";

type IconName = ComponentProps<typeof Ionicons>["name"];

// Los tipos de mandado están fijos en la base (create_errand); sus tarifas mínimas salen de platform_settings.
export const ERRAND_TYPES: { id: ErrandType; label: string; description: string; icon: IconName }[] = [
	{ id: "simple", label: "Mandado", description: "Recoger, comprar o llevar algo sin esperar.", icon: "bag-handle-outline" },
	{ id: "with_wait", label: "Mandado con espera", description: "Banco, trámites o filas: el repartidor espera por ti.", icon: "hourglass-outline" },
	{ id: "document", label: "Documentos", description: "Entrega o recolección de documentos.", icon: "document-text-outline" },
	{ id: "freight", label: "Flete", description: "Cargas grandes o mudanzas; pide camioneta o mayor.", icon: "car-outline" },
];

export const ERRAND_LABELS: Record<ErrandType, string> = {
	simple: "Mandado",
	with_wait: "Mandado con espera",
	document: "Documentos",
	freight: "Flete",
};

export const ERRAND_PAYMENT_LABELS: Record<ErrandPayment, { title: string; hint: string }> = {
	driver_advances: {
		title: "El repartidor lo adelanta",
		hint: "Pone el dinero de su bolsa y tú le pagas todo al recibir.",
	},
	driver_picks_up: {
		title: "Pasa por el dinero contigo",
		hint: "Antes de hacer el mandado pasa a recoger el dinero contigo.",
	},
};
