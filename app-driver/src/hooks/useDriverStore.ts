import { cashReturnPending } from "@coco/shared/utils/orderRoute";
import { create } from "zustand";
import type {
	GeoLocation,
	Order,
	WeeklySchedule,
} from "@coco/shared/core/entities";

// Pedido tal como lo ve el repartidor: el pedido y el negocio que lo prepara.
export interface DriverOrder extends Order {
	businessName: string;
	businessAddress: string;
	businessPhone: string;
	businessLogoUrl?: string;
	businessLocation?: GeoLocation;
	// Solo en ofertas: km del negocio al cliente (la base lo calcula sin revelar la dirección)
	// y cuándo vence la oferta para este repartidor.
	deliveryDistanceKm?: number;
	pickupArea?: string; // oferta: dirección completa donde recoge
	deliveryArea?: string; // oferta: colonia/localidad, municipio y estado donde entrega (sin calle)
	offerExpiresAt?: Date;
	// Solo en ofertas de mandado: la contraoferta de tarifa que este repartidor tiene pendiente.
	myCounteroffer?: number;
}

// Vínculo con un negocio: invitación pendiente o repartidor propio activo.
export interface DriverLink {
	id: string;
	businessId: string;
	businessName: string;
	businessAddress: string;
	businessLogoUrl?: string;
	status: "pending" | "active";
	paused: boolean;
	schedule: WeeklySchedule | null;
	// Solo vínculos activos y sin pausa: ¿está ahora dentro de su horario? null = no aplica.
	onShift: boolean | null;
	createdAt: Date;
}

export type StatsPeriod = "today" | "week" | "month";
export interface PeriodStats {
	deliveries: number;
	// Tarifas de envío de las entregas como independiente (las de un negocio propio
	// se pactan fuera de la app).
	independentEarnings: number;
}
export type DriverStats = Record<StatsPeriod, PeriodStats>;

export interface DriverRating {
	average: number | null;
	total: number;
}

interface DriverState {
	orders: DriverOrder[];
	links: DriverLink[];
	isOnline: boolean;
	independentMode: boolean;
	stats: DriverStats | null;
	rating: DriverRating | null;
	historyDone: boolean;
	loaded: boolean;

	setOrders: (orders: DriverOrder[], historyDone: boolean) => void;
	appendOrders: (orders: DriverOrder[]) => void;
	upsertOrder: (order: DriverOrder) => void;
	removeOrder: (orderId: string) => void;
	expireOffers: (now?: number) => void;
	setLinks: (links: DriverLink[]) => void;
	setAvailability: (isOnline: boolean, independentMode: boolean) => void;
	setStats: (stats: DriverStats) => void;
	setRating: (rating: DriverRating) => void;
	setHistoryDone: (done: boolean) => void;
	markLoaded: () => void;
	reset: () => void;
}

const byNewest = (a: DriverOrder, b: DriverOrder) =>
	b.createdAt.getTime() - a.createdAt.getTime();

const initial = {
	orders: [] as DriverOrder[],
	links: [] as DriverLink[],
	isOnline: false,
	independentMode: false,
	stats: null as DriverStats | null,
	rating: null as DriverRating | null,
	historyDone: false,
	loaded: false,
};

export const useDriverStore = create<DriverState>((set) => ({
	...initial,
	// La recarga trae solo la primera página del historial: las más viejas que ya se habían bajado se quedan.
	setOrders: (orders, historyDone) =>
		set((state) => {
			const ids = new Set(orders.map((o) => o.id));
			const oldest = Math.min(...orders.filter(isFinished).map((o) => o.createdAt.getTime()));
			const older = historyDone
				? []
				: state.orders.filter((o) => isFinished(o) && !ids.has(o.id) && o.createdAt.getTime() < oldest);
			return {
				orders: [...orders, ...older].sort(byNewest),
				historyDone: older.length ? state.historyDone : historyDone,
			};
		}),
	appendOrders: (incoming) =>
		set((state) => {
			const ids = new Set(state.orders.map((o) => o.id));
			const fresh = incoming.filter((o) => !ids.has(o.id));
			return { orders: [...state.orders, ...fresh].sort(byNewest) };
		}),
	upsertOrder: (order) =>
		set((state) => {
			const rest = state.orders.filter((o) => o.id !== order.id);
			return { orders: [...rest, order].sort(byNewest) };
		}),
	removeOrder: (orderId) =>
		set((state) => ({
			orders: state.orders.filter((o) => o.id !== orderId),
		})),
	// Una oferta vencida deja de mostrarse aunque la base no avise (no hay evento al vencer).
	expireOffers: (now = Date.now()) =>
		set((state) => {
			const alive = state.orders.filter(
				(o) =>
					!(isOffer(o) && o.offerExpiresAt && o.offerExpiresAt.getTime() <= now),
			);
			return alive.length === state.orders.length ? state : { orders: alive };
		}),
	setLinks: (links) => set({ links }),
	setAvailability: (isOnline, independentMode) =>
		set({ isOnline, independentMode }),
	setStats: (stats) => set({ stats }),
	setRating: (rating) => set({ rating }),
	setHistoryDone: (historyDone) => set({ historyDone }),
	markLoaded: () => set({ loaded: true }),
	reset: () => set(initial),
}));

// ---------- Derivados ----------
// Oferta = pedido aceptado sin repartidor que la base le ofreció a este usuario.
export const isOffer = (o: DriverOrder) =>
	o.status === "accepted" && !o.driverId;
/**
 * El repartidor comparte su ubicación (con el cliente y el negocio): pedido aceptado o en camino, mandado ya iniciado
 * (en cualquier parada) y, si regresa el efectivo al negocio, hasta entregarlo. Igual que `order_tracking_live` en la base.
 */
export const isSharingLocation = (o: DriverOrder) =>
	o.fulfillment === "delivery" &&
	(o.kind === "errand"
		? o.status === "in_transit" || (o.status === "assigned" && !!o.startedAt)
		: o.status === "assigned" || o.status === "in_transit" || cashReturnPending(o));
export const isActive = (o: DriverOrder) =>
	o.status === "assigned" || o.status === "in_transit";
export const isFinished = (o: DriverOrder) =>
	o.status === "delivered" || o.status === "cancelled";
