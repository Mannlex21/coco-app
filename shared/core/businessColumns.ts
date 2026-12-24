import type { Database } from "./database.types";

type Row = Database["public"]["Tables"]["businesses"]["Row"];

/** Los adeudos no se leen desde las apps: cualquier cliente que ve el negocio los vería también. */
type Billing = "weeklyDebt" | "paymentDeadline" | "lastPaymentDate";

const COLUMNS = [
	"accepts_card", "address", "address_parts", "alcohol_allowed", "approved_at", "autoAssignDrivers",
	"autoAssignIndependents", "autoSchedule", "category", "coverUrl", "createdAt", "deactivatedFrom",
	"delivery_vehicles", "deliveryCost", "deposit_amount", "deposit_hold_minutes", "deposit_refund_days",
	"deposit_required", "description", "free_shipping_min", "free_shipping_sponsor", "fulfillment_modes", "id",
	"isOpen", "location", "logoUrl", "max_staff", "minOrder", "municipality_key", "name", "openingHours",
	"own_delivery_pricing", "ownerId", "phone", "plan", "platformFee", "preorder_deposit_percent",
	"prepTimeMinutes", "rating", "require_delivery_pin", "service_capacity", "service_places",
	"service_slot_minutes", "service_strikes_from", "status", "timezone", "totalOrders", "updatedAt",
] as const satisfies readonly (keyof Row)[];

// Falla al compilar si la tabla gana una columna y nadie la agregó aquí (ni al GRANT de la base).
const complete: [Exclude<keyof Row, (typeof COLUMNS)[number] | Billing>] extends [never] ? true : never = true;
void complete;

/** Para `.select()` de negocios en lugar de `*`. El tipo «*» solo es para que supabase-js infiera la fila. */
export const BUSINESS_COLUMNS = COLUMNS.join(",") as "*";
