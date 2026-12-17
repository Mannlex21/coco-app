import type { Business } from "@coco/shared/core/entities";
import { isOrderable, type CatalogProduct } from "./useBusinessCatalog";

/**
 * Motivo por el que un producto no se puede pedir ahora (null si se puede). Los productos se piden con
 * envío o recogida y el negocio abierto; los servicios solo con cita (la base valida el horario de la cita).
 */
export const productBlockReason = (business: Business, p: CatalogProduct): string | null => {
	const modes = business.fulfillmentModes;
	const sellsProducts = modes.includes("delivery") || modes.includes("pickup");
	const sellsServices = modes.includes("service");
	if (!isOrderable(p)) return "Agotado";
	if (p.kind === "service") return sellsServices ? null : "No disponible";
	if (!sellsProducts) return "No disponible";
	// Un encargo se puede pedir con el negocio cerrado: se programa para después.
	return business.isOpen || p.leadTimeHours != null ? null : "Cerrado";
};
