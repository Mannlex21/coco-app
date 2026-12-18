import type { SupabaseClient } from "@supabase/supabase-js";
import type { Tables } from "@coco/shared/core/database.types";
import type {
	ErrandPayment,
	ErrandType,
	GeoLocation,
	VehicleType,
} from "@coco/shared/core/entities";
import { mapOrder, mapOrderItem, type OrderItemRow } from "@coco/shared/core/mappers";
import { useAppStore } from "@coco/shared/hooks/useAppStore";
import { TABLES } from "@coco/shared/constants";
import { isValidGeo } from "@/utils/geo";
import type {
	DriverLink,
	DriverOrder,
	DriverRating,
	DriverStats,
} from "./useDriverStore";

// RLS: el repartidor solo lee los pedidos que son suyos; los negocios son de lectura pública.
// Las ofertas (pedidos aún sin repartidor) llegan por driver_offers(), sin datos del cliente.
const ORDER_SELECT =
	"*, order_items(*, products(name)), business:businesses(name, address, phone, logoUrl, location)";
// Se cargan completos los pedidos en curso y solo una página del historial.
export const HISTORY_PAGE_SIZE = 30;

type OrderRow = Tables<"orders"> & {
	order_items: OrderItemRow[] | null;
	business: {
		name: string;
		address: string;
		phone: string;
		logoUrl: string | null;
		location: unknown;
	} | null;
};

const toGeo = (value: unknown): GeoLocation | undefined => {
	const geo = value as Partial<GeoLocation> | null;
	return isValidGeo(geo) ? { lat: geo.lat, lng: geo.lng } : undefined;
};

const toDriverOrder = (row: OrderRow): DriverOrder => ({
	...mapOrder(row, row.order_items ?? []),
	businessName: row.business?.name ?? (row.kind === "errand" ? "Mandado" : "Negocio"),
	businessAddress: row.business?.address ?? "",
	businessPhone: row.business?.phone ?? "",
	businessLogoUrl: row.business?.logoUrl ?? undefined,
	businessLocation: toGeo(row.business?.location),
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
	business_location: unknown;
	delivery_distance_km: number | null;
	offer_expires_at: string;
	items: unknown;
	kind: "business" | "errand";
	errand_type: ErrandType | null;
	errand_description: string | null;
	errand_payment: ErrandPayment | null;
	my_counteroffer: number | null;
	min_vehicle: VehicleType | null;
	allowed_vehicles: VehicleType[] | null;
	driver_fee: number;
	free_shipping: boolean;
	delivery_area: string;
}

// Una oferta trae la dirección del negocio y solo la zona del cliente (colonia, municipio, estado); calle, cliente y notas se ven al aceptar.
const offerToDriverOrder = (row: OfferRow): DriverOrder => ({
	id: row.id,
	kind: row.kind,
	fulfillment: "delivery", // las ofertas son siempre entregas
	depositAmount: 0,
	noShow: false,
	pinRequired: true, // una oferta aún no tiene repartidor: se confirma al aceptarla
	totalIsEstimate: false,
	businessId: row.business_id ?? "",
	status: "accepted",
	clientId: "",
	clientName: "",
	clientPhone: "",
	items: ((row.items ?? []) as OrderItemRow[]).map(mapOrderItem),
	offeredCount: 0,
	deliveryAddress: "",
	subtotal: row.subtotal,
	deliveryCost: row.delivery_cost,
	driverFee: row.driver_fee ?? 0,
	driverFeeExtra: 0,
	freeShipping: row.free_shipping ?? false,
	shippingCredit: 0,
	platformFee: 0,
	total: row.total,
	paymentStatus: "pending",
	createdAt: new Date(row.created_at),
	updatedAt: new Date(row.updated_at),
	businessName: row.business_name,
	businessAddress: row.business_address,
	businessPhone: row.business_phone,
	businessLogoUrl: row.business_logo_url ?? undefined,
	businessLocation: toGeo(row.business_location),
	deliveryDistanceKm: row.delivery_distance_km ?? undefined,
	pickupArea: row.business_address || undefined,
	deliveryArea: row.delivery_area || undefined,
	offerExpiresAt: new Date(row.offer_expires_at),
	errandType: row.errand_type ?? undefined,
	errandDescription: row.errand_description ?? undefined,
	errandPayment: row.errand_payment ?? undefined,
	myCounteroffer: row.my_counteroffer ?? undefined,
	minVehicle: row.min_vehicle ?? undefined,
	allowedVehicles: row.allowed_vehicles ?? undefined,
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

const fetchOrdersWhere = async (
	supabase: SupabaseClient,
	statuses: string[],
	range?: { from: number; to: number },
): Promise<DriverOrder[]> => {
	// Sin este filtro la base también devuelve los pedidos que la cuenta hizo como cliente o negocio.
	const driverId = useAppStore.getState().user?.id;
	if (!driverId) return [];
	let query = supabase
		.from(TABLES.ORDERS)
		.select(ORDER_SELECT)
		.eq("driver_id", driverId)
		.in("status", statuses)
		.order("created_at", { ascending: false });
	if (range) query = query.range(range.from, range.to);
	const { data, error } = await query;
	if (error) throw error;
	return ((data ?? []) as unknown as OrderRow[]).map(toDriverOrder);
};

const FINISHED = ["delivered", "cancelled"];

export const fetchDriverOrders = async (
	supabase: SupabaseClient,
): Promise<{ orders: DriverOrder[]; historyDone: boolean }> => {
	const [active, history, offers] = await Promise.all([
		fetchOrdersWhere(supabase, ["assigned", "in_transit"]),
		fetchOrdersWhere(supabase, FINISHED, {
			from: 0,
			to: HISTORY_PAGE_SIZE - 1,
		}),
		fetchOffers(supabase),
	]);
	return {
		orders: [...active, ...history, ...offers],
		historyDone: history.length < HISTORY_PAGE_SIZE,
	};
};

/** Siguiente página del historial (entregados y cancelados). */
export const fetchHistoryPage = async (
	supabase: SupabaseClient,
	alreadyLoaded: number,
): Promise<{ orders: DriverOrder[]; done: boolean }> => {
	const orders = await fetchOrdersWhere(supabase, FINISHED, {
		from: alreadyLoaded,
		to: alreadyLoaded + HISTORY_PAGE_SIZE - 1,
	});
	return { orders, done: orders.length < HISTORY_PAGE_SIZE };
};

// null = el pedido ya no es visible para este repartidor (lo tomó otro, lo soltó, etc.).
export const fetchDriverOrder = async (
	supabase: SupabaseClient,
	orderId: string,
): Promise<DriverOrder | null> => {
	const driverId = useAppStore.getState().user?.id;
	if (!driverId) return null;
	const { data, error } = await supabase
		.from(TABLES.ORDERS)
		.select(ORDER_SELECT)
		.eq("id", orderId)
		.eq("driver_id", driverId)
		.maybeSingle();
	if (error) throw error;
	if (data) return toDriverOrder(data as unknown as OrderRow);
	return (await fetchOffers(supabase, orderId))[0] ?? null;
};

export const fetchDriverLinks = async (
	supabase: SupabaseClient,
	driverId: string,
): Promise<DriverLink[]> => {
	const [linksRes, shiftRes] = await Promise.all([
		supabase
			.from(TABLES.BUSINESS_DRIVERS)
			.select(
				"id, business_id, status, paused, schedule, created_at, business:businesses(name, address, logoUrl)",
			)
			.eq("driver_id", driverId)
			.order("created_at", { ascending: false }),
		supabase.rpc("my_shift_status"),
	]);
	if (linksRes.error) throw linksRes.error;
	// El turno es informativo: si falla no se pierden los vínculos.
	const shifts = new Map<string, boolean>(
		(shiftRes.data ?? []).map(
			(s: { business_id: string; on_shift: boolean }) =>
				[s.business_id, s.on_shift] as [string, boolean],
		),
	);
	return (linksRes.data ?? []).map((row: any) => ({
		id: row.id,
		businessId: row.business_id,
		businessName: row.business?.name ?? "Negocio",
		businessAddress: row.business?.address ?? "",
		businessLogoUrl: row.business?.logoUrl ?? undefined,
		status: row.status,
		paused: row.paused,
		schedule: row.schedule ?? null,
		onShift: shifts.get(row.business_id) ?? null,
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

export const fetchDriverStats = async (
	supabase: SupabaseClient,
): Promise<DriverStats> => {
	const { data, error } = await supabase.rpc("driver_stats");
	if (error) throw error;
	const raw = (data ?? {}) as Record<
		string,
		{ deliveries?: number; independent_earnings?: number }
	>;
	const pick = (key: string) => ({
		deliveries: Number(raw[key]?.deliveries ?? 0),
		independentEarnings: Number(raw[key]?.independent_earnings ?? 0),
	});
	return { today: pick("today"), week: pick("week"), month: pick("month") };
};

export const fetchDriverRating = async (
	supabase: SupabaseClient,
): Promise<DriverRating> => {
	const { data, error } = await supabase.rpc("driver_rating");
	if (error) throw error;
	const row = data?.[0];
	return {
		average: row?.average != null ? Number(row.average) : null,
		total: Number(row?.total ?? 0),
	};
};

export interface WeeklySummary {
	weekStart: string; // YYYY-MM-DD (lunes)
	deliveries: number;
	feeAmount: number;
	deadline: string;
	status: "open" | "due" | "pending_review" | "approved" | "rejected";
}

export const fetchWeeklySummary = async (
	supabase: SupabaseClient,
): Promise<WeeklySummary[]> => {
	const { data, error } = await supabase.rpc("driver_weekly_summary", {
		p_weeks: 6,
	});
	if (error) throw error;
	return (data ?? []).map((r: any) => ({
		weekStart: r.week_start,
		deliveries: Number(r.deliveries),
		feeAmount: Number(r.fee_amount),
		deadline: r.deadline,
		status: r.status as WeeklySummary["status"],
	}));
};

export interface ErrandSettings {
	minFee: Record<ErrandType, number>;
	maxAdvance: number;
}

// Mínimos de tarifa y tope de dinero que fija el administrador (platform_settings).
export const fetchErrandSettings = async (
	supabase: SupabaseClient,
): Promise<ErrandSettings> => {
	const { data, error } = await supabase
		.from("platform_settings")
		.select("key, value")
		.like("key", "errand_%");
	if (error) throw error;
	const values = new Map<string, number>(
		(data ?? []).map((r: { key: string; value: number }) => [r.key, Number(r.value)]),
	);
	return {
		minFee: {
			simple: values.get("errand_min_fee_simple") ?? 25,
			with_wait: values.get("errand_min_fee_with_wait") ?? 50,
			document: values.get("errand_min_fee_document") ?? 30,
			freight: values.get("errand_min_fee_freight") ?? 150,
		},
		maxAdvance: values.get("errand_max_advance") ?? 500,
	};
};
