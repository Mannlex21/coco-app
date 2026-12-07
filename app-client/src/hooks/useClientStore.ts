import { create } from "zustand";

export interface OrderBusinessInfo {
	name: string;
	phone: string;
	timezone: string;
	logoUrl?: string;
	depositRefundDays: number;
}

export interface OrderDriverInfo {
	name: string;
	phone: string;
}

interface ClientState {
	/** Datos del negocio y del repartidor de cada pedido (el pedido solo trae sus ids). */
	businesses: Record<string, OrderBusinessInfo>;
	drivers: Record<string, OrderDriverInfo>;
	loaded: boolean;
	merge: (
		businesses: Record<string, OrderBusinessInfo>,
		drivers: Record<string, OrderDriverInfo>,
	) => void;
	setLoaded: (loaded: boolean) => void;
	reset: () => void;
}

export const useClientStore = create<ClientState>((set) => ({
	businesses: {},
	drivers: {},
	loaded: false,
	merge: (businesses, drivers) =>
		set((s) => ({
			businesses: { ...s.businesses, ...businesses },
			drivers: { ...s.drivers, ...drivers },
		})),
	setLoaded: (loaded) => set({ loaded }),
	reset: () => set({ businesses: {}, drivers: {}, loaded: false }),
}));
