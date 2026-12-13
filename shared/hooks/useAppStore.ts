import { create } from "zustand";
import { persist, createJSONStorage } from "zustand/middleware";
import * as SecureStore from "expo-secure-store";
import { User } from "@coco/shared/core/entities/User";
import { Order } from "@coco/shared/core/entities/Order";
import { Business } from "@coco/shared/core/entities/Business";

export interface CartItemModifier {
	/** Opción elegida (para reabrirla al editar la línea); los carritos viejos no lo traen. */
	optionId?: string;
	name: string;
	price: number;
}

export interface CartItem {
	/** Identifica la línea: el mismo producto con otros extras o nota es otra línea. */
	lineId: string;
	productId: string;
	productName: string;
	productPrice: number;
	quantity: number;
	kind: "product" | "service";
	modifiers: CartItemModifier[];
	/** Límite por pedido del producto (la base lo exige al crear el pedido). */
	maxPerOrder: number | null;
	imageUrl?: string;
	/** false: el producto no lleva imagen; no se pinta ni la de relleno. */
	showImage?: boolean;
	/** Instrucciones especiales del cliente para este artículo. */
	note?: string;
	/** Solo servicios: minutos que dura. */
	durationMinutes?: number | null;
	/** Servicio con precio aproximado: el negocio fija el final al cerrar. */
	isEstimate?: boolean;
}

export const cartLineId = (productId: string, modifiers: CartItemModifier[], note = "") =>
	[productId, modifiers.map((m) => m.name).sort().join("|"), note.trim()].join("::");

/** Precio de una unidad con sus extras. */
export const cartItemUnitPrice = (item: CartItem) =>
	item.productPrice + item.modifiers.reduce((sum, m) => sum + m.price, 0);

export interface AppState {
	user: User | null;
	isLoadingAuth: boolean;
	setUser: (user: User | null) => void;
	setLoadingAuth: (loading: boolean) => void;
	/** Rol de la app en ejecución (fijo por app); da el color de acento aun sin sesión. */
	appRole: "business" | "driver" | "client" | "admin" | null;
	setAppRole: (role: "business" | "driver" | "client" | "admin") => void;
	authError: string | null;
	setAuthError: (error: string | null) => void;
	/** Hay sesión guardada pero no se pudo cargar la cuenta (sin red): se ofrece reintentar. */
	sessionLoadFailed: boolean;
	setSessionLoadFailed: (failed: boolean) => void;
	activeOrder: Order | null;
	setActiveOrder: (order: Order | null) => void;
	activeBusiness: Business | null;
	setActiveBusiness: (business: Business | null) => void;
	cart: CartItem[];
	cartBusinessId: string | null;
	/** Nota para el negocio, a nivel pedido (no por producto). */
	cartNote: string;
	setCartNote: (note: string) => void;
	/** Nota para el repartidor (solo envío a domicilio). */
	cartDriverNote: string;
	setCartDriverNote: (note: string) => void;
	addToCart: (item: CartItem, businessId: string) => void;
	removeFromCart: (lineId: string) => void;
	/** Cambia una línea por otra (editar extras o nota); si la nueva ya existe, se suman las cantidades. */
	replaceCartLine: (oldLineId: string, item: CartItem) => void;
	/** Pone al día el precio de los productos del carrito (por id de producto) cuando el negocio los cambió. */
	updateCartPrices: (prices: Record<string, number>) => void;
	incrementItem: (lineId: string) => void;
	decrementItem: (lineId: string) => void;
	clearCart: () => void;
	cartTotal: () => number;
	cartCount: () => number;
	/** app-business: con qué cuenta se trabaja, la de dueño (negocios propios) o la de empleado (negocios donde trabajo). */
	accessMode: "owner" | "staff";
	setAccessMode: (mode: "owner" | "staff") => void;
	themeMode: "light" | "dark";
	setThemeMode: (mode: "light" | "dark") => void;
}

const secureStorage = {
	getItem: async (name: string): Promise<string | null> => {
		return (await SecureStore.getItemAsync(name)) || null;
	},
	setItem: async (name: string, value: string): Promise<void> => {
		await SecureStore.setItemAsync(name, value);
	},
	removeItem: async (name: string): Promise<void> => {
		await SecureStore.deleteItemAsync(name);
	},
};

export const useAppStore = create<AppState>()(
	persist(
		(set, get) => ({
			user: null,
			isLoadingAuth: true,
			setUser: (user) => set({ user }),
			setLoadingAuth: (isLoadingAuth) => set({ isLoadingAuth }),
			appRole: null,
			setAppRole: (appRole) => set({ appRole }),
			authError: null,
			setAuthError: (authError) => set({ authError }),
			sessionLoadFailed: false,
			setSessionLoadFailed: (sessionLoadFailed) => set({ sessionLoadFailed }),
			accessMode: "owner",
			// Al cambiar de cuenta se suelta el negocio activo: la lista se vuelve a cargar con el otro filtro.
			setAccessMode: (accessMode) =>
				set((state) => (state.accessMode === accessMode ? state : { accessMode, activeBusiness: null })),
			themeMode: "light",
			setThemeMode: (mode) => set({ themeMode: mode }),
			activeOrder: null,
			setActiveOrder: (activeOrder) => set({ activeOrder }),
			activeBusiness: null,
			setActiveBusiness: (activeBusiness) => set({ activeBusiness }),
			cart: [],
			cartBusinessId: null,
			cartNote: "",
			setCartNote: (cartNote) => set({ cartNote }),
			cartDriverNote: "",
			setCartDriverNote: (cartDriverNote) => set({ cartDriverNote }),

			// El carrito es de un solo negocio y de un solo tipo (productos o servicios): al cambiar
			// cualquiera de los dos se reemplaza. La pantalla pide confirmación antes de llamar.
			addToCart: (item, businessId) =>
				set((state) => {
					const sameBusiness = state.cartBusinessId === businessId;
					const sameKind = state.cart.every((c) => c.kind === item.kind);
					if (!sameBusiness || !sameKind) {
						return { cart: [item], cartBusinessId: businessId, cartNote: "", cartDriverNote: "" };
					}
					const existing = state.cart.find((c) => c.lineId === item.lineId);
					if (existing) {
						const max = item.maxPerOrder ?? Infinity;
						return {
							cart: state.cart.map((c) =>
								c.lineId === item.lineId
									? { ...c, quantity: Math.min(c.quantity + item.quantity, max) }
									: c,
							),
						};
					}
					return { cart: [...state.cart, item], cartBusinessId: businessId };
				}),

			updateCartPrices: (prices) =>
				set((state) => ({
					cart: state.cart.map((c) =>
						prices[c.productId] != null ? { ...c, productPrice: prices[c.productId] } : c,
					),
				})),

			replaceCartLine: (oldLineId, item) =>
				set((state) => {
					const others = state.cart.filter((c) => c.lineId !== oldLineId);
					const duplicate = others.some((c) => c.lineId === item.lineId);
					if (duplicate) {
						const max = item.maxPerOrder ?? Infinity;
						return {
							cart: others.map((c) =>
								c.lineId === item.lineId ? { ...c, quantity: Math.min(c.quantity + item.quantity, max) } : c,
							),
						};
					}
					return { cart: state.cart.map((c) => (c.lineId === oldLineId ? item : c)) };
				}),

			removeFromCart: (lineId) =>
				set((state) => {
					const newCart = state.cart.filter((c) => c.lineId !== lineId);
					return {
						cart: newCart,
						cartBusinessId: newCart.length === 0 ? null : state.cartBusinessId,
						cartNote: newCart.length === 0 ? "" : state.cartNote,
						cartDriverNote: newCart.length === 0 ? "" : state.cartDriverNote,
					};
				}),

			incrementItem: (lineId) =>
				set((state) => ({
					cart: state.cart.map((c) =>
						c.lineId === lineId && c.quantity < (c.maxPerOrder ?? Infinity)
							? { ...c, quantity: c.quantity + 1 }
							: c,
					),
				})),

			decrementItem: (lineId) =>
				set((state) => {
					const item = state.cart.find((c) => c.lineId === lineId);
					if (!item) return state;
					if (item.quantity <= 1) {
						const newCart = state.cart.filter((c) => c.lineId !== lineId);
						return {
							cart: newCart,
							cartBusinessId: newCart.length === 0 ? null : state.cartBusinessId,
						cartNote: newCart.length === 0 ? "" : state.cartNote,
						cartDriverNote: newCart.length === 0 ? "" : state.cartDriverNote,
						};
					}
					return {
						cart: state.cart.map((c) =>
							c.lineId === lineId ? { ...c, quantity: c.quantity - 1 } : c,
						),
					};
				}),

			clearCart: () => set({ cart: [], cartBusinessId: null, cartNote: "", cartDriverNote: "" }),

			cartTotal: () =>
				get().cart.reduce(
					(sum, item) => sum + cartItemUnitPrice(item) * item.quantity,
					0,
				),

			cartCount: () =>
				get().cart.reduce((sum, item) => sum + item.quantity, 0),
		}),
		{
			name: "coco-app-storage",
			version: 1,
			// La versión 0 guardaba el carrito sin extras ni líneas: se descarta.
			migrate: (persisted: any, version) =>
				version < 1 ? { ...persisted, cart: [], cartBusinessId: null } : persisted,
			storage: createJSONStorage(() => secureStorage),
			partialize: (state) => ({
				cart: state.cart,
				cartBusinessId: state.cartBusinessId,
				cartNote: state.cartNote,
				cartDriverNote: state.cartDriverNote,
				themeMode: state.themeMode,
				accessMode: state.accessMode,
			}),
		},
	),
);
