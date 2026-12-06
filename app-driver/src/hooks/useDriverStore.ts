import { create } from "zustand";
import type { Order, WeeklySchedule } from "@coco/shared/core/entities";

// Pedido tal como lo ve el repartidor: el pedido y el negocio que lo prepara.
export interface DriverOrder extends Order {
	businessName: string;
	businessAddress: string;
	businessPhone: string;
	businessLogoUrl?: string;
}

// Vínculo con un negocio: invitación pendiente o repartidor propio activo.
export interface DriverLink {
	id: string;
	businessId: string;
	businessName: string;
	businessAddress: string;
	status: "pending" | "active";
	paused: boolean;
	schedule: WeeklySchedule | null;
	createdAt: Date;
}

interface DriverState {
	orders: DriverOrder[];
	links: DriverLink[];
	isOnline: boolean;
	independentMode: boolean;
	loaded: boolean;

	setOrders: (orders: DriverOrder[]) => void;
	upsertOrder: (order: DriverOrder) => void;
	removeOrder: (orderId: string) => void;
	setLinks: (links: DriverLink[]) => void;
	setAvailability: (isOnline: boolean, independentMode: boolean) => void;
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
	loaded: false,
};

export const useDriverStore = create<DriverState>((set) => ({
	...initial,
	setOrders: (orders) => set({ orders: [...orders].sort(byNewest) }),
	upsertOrder: (order) =>
		set((state) => {
			const rest = state.orders.filter((o) => o.id !== order.id);
			return { orders: [...rest, order].sort(byNewest) };
		}),
	removeOrder: (orderId) =>
		set((state) => ({
			orders: state.orders.filter((o) => o.id !== orderId),
		})),
	setLinks: (links) => set({ links }),
	setAvailability: (isOnline, independentMode) =>
		set({ isOnline, independentMode }),
	markLoaded: () => set({ loaded: true }),
	reset: () => set(initial),
}));

// ---------- Derivados ----------
// Oferta = pedido aceptado sin repartidor que la base le ofreció a este usuario (RLS).
export const isOffer = (o: DriverOrder) =>
	o.status === "accepted" && !o.driverId;
export const isActive = (o: DriverOrder) =>
	o.status === "assigned" || o.status === "in_transit";
export const isFinished = (o: DriverOrder) =>
	o.status === "delivered" || o.status === "cancelled";
