import type { SupabaseClient } from "@supabase/supabase-js";
import type { Tables } from "@coco/shared/core/database.types";
import { mapOrder, mapOrderItem, type OrderItemRow } from "@coco/shared/core/mappers";
import { TABLES } from "@coco/shared/constants";
import type { DriverLink, DriverOrder } from "./useDriverStore";

// RLS: el repartidor solo lee los pedidos que son suyos; los negocios son de lectura pública.
// Las ofertas (pedidos aún sin repartidor) llegan por driver_offers(), sin datos del cliente.
const ORDER_SELECT =
	"*, order_items(*, products(name)), business:businesses(name, address, phone, logoUrl)";
const HISTORY_LIMIT = 200;

type OrderRow = Tables<"orders"> & {
	order_items: OrderItemRow[] | null;
	business: {
		name: string;
		address: string;
		phone: string;
		logoUrl: string | null;
	} | null;
};

const toDriverOrder = (row: OrderRow): DriverOrder => ({
	...mapOrder(row, row.order_items ?? []),
	businessName: row.business?.name ?? "Negocio",
	businessAddress: row.business?.address ?? "",
	businessPhone: row.business?.phone ?? "",
	businessLogoUrl: row.business?.logoUrl ?? undefined,
});

interface OfferRow {
	id: string;
	business_id: string;
	created_at: string;
	updated_at: string;
	subtotal: number;
	delivery_cost: number;
	total: number;
	business_name: string;
	business_address: string;
	business_phone: string;
	business_logo_url: string | null;
	items: unknown;
}

// Una oferta no trae cliente, dirección de entrega ni notas: eso se ve al aceptarla.
const offerToDriverOrder = (row: OfferRow): DriverOrder => ({
	id: row.id,
	businessId: row.business_id,
	status: "accepted",
	clientId: "",
	clientName: "",
	clientPhone: "",
	items: ((row.items ?? []) as OrderItemRow[]).map(mapOrderItem),
	offeredCount: 0,
	deliveryAddress: "",
	subtotal: row.subtotal,
	deliveryCost: row.delivery_cost,
	platformFee: 0,
	total: row.total,
	paymentStatus: "pending",
	createdAt: new Date(row.created_at),
	updatedAt: new Date(row.updated_at),
	businessName: row.business_name,
	businessAddress: row.business_address,
	businessPhone: row.business_phone,
	businessLogoUrl: row.business_logo_url ?? undefined,
});

const fetchOffers = async (
	supabase: SupabaseClient,
	orderId: string | null = null,
): Promise<DriverOrder[]> => {
	const { data, error } = await supabase.rpc("driver_offers", {
		p_order_id: orderId ?? undefined,
	});
	if (error) throw error;
	return ((data ?? []) as unknown as OfferRow[]).map(offerToDriverOrder);
};

export const fetchDriverOrders = async (
	supabase: SupabaseClient,
): Promise<DriverOrder[]> => {
	const [own, offers] = await Promise.all([
		supabase
			.from(TABLES.ORDERS)
			.select(ORDER_SELECT)
			.order("created_at", { ascending: false })
			.limit(HISTORY_LIMIT),
		fetchOffers(supabase),
	]);
	if (own.error) throw own.error;
	return [
		...((own.data ?? []) as unknown as OrderRow[]).map(toDriverOrder),
		...offers,
	];
};

// null = el pedido ya no es visible para este repartidor (lo tomó otro, lo soltó, etc.).
export const fetchDriverOrder = async (
	supabase: SupabaseClient,
	orderId: string,
): Promise<DriverOrder | null> => {
	const { data, error } = await supabase
		.from(TABLES.ORDERS)
		.select(ORDER_SELECT)
		.eq("id", orderId)
		.maybeSingle();
	if (error) throw error;
	if (data) return toDriverOrder(data as unknown as OrderRow);
	return (await fetchOffers(supabase, orderId))[0] ?? null;
};

export const fetchDriverLinks = async (
	supabase: SupabaseClient,
	driverId: string,
): Promise<DriverLink[]> => {
	const { data, error } = await supabase
		.from(TABLES.BUSINESS_DRIVERS)
		.select(
			"id, business_id, status, paused, schedule, created_at, business:businesses(name, address)",
		)
		.eq("driver_id", driverId)
		.order("created_at", { ascending: false });
	if (error) throw error;
	return (data ?? []).map((row: any) => ({
		id: row.id,
		businessId: row.business_id,
		businessName: row.business?.name ?? "Negocio",
		businessAddress: row.business?.address ?? "",
		status: row.status,
		paused: row.paused,
		schedule: row.schedule ?? null,
		createdAt: new Date(row.created_at),
	}));
};

export const fetchDriverAvailability = async (
	supabase: SupabaseClient,
	driverId: string,
) => {
	const { data, error } = await supabase
		.from("driver_availability")
		.select("is_online, independent_mode")
		.eq("driver_id", driverId)
		.maybeSingle();
	if (error) throw error;
	return {
		isOnline: data?.is_online ?? false,
		independentMode: data?.independent_mode ?? false,
	};
};
