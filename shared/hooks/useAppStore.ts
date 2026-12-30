import { tierPrice, lineUnits } from "@coco/shared/core/productOptions";
import type { AttachmentCount, AttachmentKind, PriceTier, SaleUnit } from "@coco/shared/core/entities/Product";
import { create } from "zustand";
import { persist, createJSONStorage } from "zustand/middleware";
import * as SecureStore from "@coco/shared/native/secureStore";
import { User } from "@coco/shared/core/entities/User";
import { Order } from "@coco/shared/core/entities/Order";
import { Business } from "@coco/shared/core/entities/Business";

export interface CartItemModifier {
	/** Opción elegida (para reabrirla al editar la línea); los carritos viejos no lo traen. */
	optionId?: string;
	/** Grupo del que se eligió (la misma opción puede estar en varios); los carritos viejos no lo traen. */
	groupId?: string;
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
	variantId?: string;
	/** Mayoreo: el precio unitario baja desde cierta cantidad. */
	priceTiers?: PriceTier[];
	/** Venta a granel: cada unidad de `quantity` es un paso de esta medida. */
	sale?: { unit: SaleUnit; step: number };
	/** Por encargo: horas mínimas de anticipación. */
	leadTimeHours?: number | null;
	attachmentKind?: AttachmentKind | null;
	/** Qué pide el producto (null = nada) y si no se puede confirmar sin ello. */
	attachmentLabel?: string | null;
	attachmentRequired?: boolean;
	/** Archivos elegidos para este renglón; se suben al confirmar. */
	attachments?: CartAttachment[];
	/** Con 'file' o 'page' la cantidad sale de los archivos y sus copias. */
	countBy?: AttachmentCount;
}

export interface CartAttachment {
	/** También es la carpeta donde se sube: el mismo archivo en dos renglones se sube una vez. */
	id: string;
	uri: string;
	name: string;
	pdf?: boolean;
	/** Páginas (una imagen es 1); sin dato si el PDF no se pudo leer. */
	pages?: number;
	copies?: number;
}

export const MAX_ATTACHMENTS = 10;
/** Cuando la cantidad sale de los archivos (fotos, documentos). */
export const MAX_COUNTED_ATTACHMENTS = 30;

/** Unidades que suman los archivos: páginas × copias, o solo copias si se cuenta por archivo. */
export const attachmentUnits = (files: CartAttachment[], countBy: AttachmentCount) =>
	files.reduce((n, f) => n + (countBy === "page" ? (f.pages ?? 0) : 1) * (f.copies ?? 1), 0);

/** La cantidad de la línea la mandan sus archivos: no se cambia con − y +. */
export const countsFiles = (item: CartItem) => !!item.countBy && item.countBy !== "manual" && !!item.attachments?.length;

/** Dos líneas iguales en una: suma cantidades y, si salen de archivos, también las copias de cada uno. */
const mergeLines = (old: CartItem, added: CartItem): CartItem => {
	if (!countsFiles(added)) return { ...old, quantity: Math.min(old.quantity + added.quantity, added.maxPerOrder ?? Infinity) };
	const attachments = old.attachments?.map((a) => ({
		...a,
		copies: (a.copies ?? 1) + (added.attachments?.find((b) => b.id === a.id)?.copies ?? 0),
	}));
	return { ...old, attachments, quantity: old.quantity + added.quantity };
};

/** Lo que se actualiza de una línea cuando el negocio cambia precios. */
export type CartPricePatch = Pick<CartItem, "productPrice" | "priceTiers" | "modifiers">;

export const cartLineId = (productId: string, modifiers: CartItemModifier[], note = "", variantId = "", attachments: CartAttachment[] = []) =>
	// Con archivos distintos son renglones distintos.
	[productId, modifiers.map((m) => m.name).sort().join("|"), note.trim(), variantId, attachments.map((a) => a.id).sort().join("|")].join("::");

/** Precio de una unidad con sus extras. */
export const cartItemUnitPrice = (item: CartItem) =>
	tierPrice(item.productPrice, item.priceTiers ?? [], item.quantity) + item.modifiers.reduce((sum, m) => sum + m.price, 0);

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
	/** Cuenta a la que pertenecen los carritos guardados. */
	cartOwnerId: string | null;
	cartBusinessId: string | null;
	/** Nota para el negocio, a nivel pedido (no por producto). */
	cartNote: string;
	setCartNote: (note: string) => void;
	/** Citas por agendar: lista aparte del carrito de productos; ninguna borra a la otra. */
	serviceCart: CartItem[];
	serviceBusinessId: string | null;
	serviceNote: string;
	setServiceNote: (note: string) => void;
	/** Nota para el repartidor (solo envío a domicilio). */
	cartDriverNote: string;
	setCartDriverNote: (note: string) => void;
	addToCart: (item: CartItem, businessId: string) => void;
	removeFromCart: (lineId: string) => void;
	/** Cambia una línea por otra (editar extras o nota); si la nueva ya existe, se suman las cantidades. */
	replaceCartLine: (oldLineId: string, item: CartItem) => void;
	/** Pone al día los precios (por línea) cuando el negocio los cambió. */
	updateCartPrices: (prices: Record<string, CartPricePatch>) => void;
	incrementItem: (lineId: string) => void;
	decrementItem: (lineId: string) => void;
	/** Sin tipo vacía las dos listas (cierre de sesión). */
	clearCart: (kind?: CartItem["kind"]) => void;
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

/** Aplica un cambio a la lista que tiene la línea; si queda vacía, suelta su negocio y sus notas. */
const withList = (state: AppState, lineId: string, change: (list: CartItem[]) => CartItem[]): Partial<AppState> => {
	const service = state.serviceCart.some((c) => c.lineId === lineId);
	const next = change(service ? state.serviceCart : state.cart);
	if (service) {
		return next.length ? { serviceCart: next } : { serviceCart: next, serviceBusinessId: null, serviceNote: "" };
	}
	return next.length ? { cart: next } : { cart: next, cartBusinessId: null, cartNote: "", cartDriverNote: "" };
};

export const useAppStore = create<AppState>()(
	persist(
		(set, get) => ({
			user: null,
			isLoadingAuth: true,
			setUser: (user) => {
				// El carrito es de una cuenta: si entra otra (por cualquier camino de salida), no lo hereda.
				const owner = get().cartOwnerId;
				if (user && owner && owner !== user.id) get().clearCart();
				set(user ? { user, cartOwnerId: user.id } : { user });
			},
			cartOwnerId: null,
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

			serviceCart: [],
			serviceBusinessId: null,
			serviceNote: "",
			setServiceNote: (serviceNote) => set({ serviceNote }),

			// Cada lista es de un solo negocio: al cambiar de negocio se reemplaza esa lista (la pantalla pide
			// confirmación antes de llamar).
			addToCart: (item, businessId) =>
				set((state) => {
					const service = item.kind === "service";
					const list = service ? state.serviceCart : state.cart;
					if ((service ? state.serviceBusinessId : state.cartBusinessId) !== businessId) {
						return service
							? { serviceCart: [item], serviceBusinessId: businessId, serviceNote: "" }
							: { cart: [item], cartBusinessId: businessId, cartNote: "", cartDriverNote: "" };
					}
					const next = list.some((c) => c.lineId === item.lineId)
						? list.map((c) =>
								c.lineId === item.lineId ? mergeLines(c, item) : c,
							)
						: [...list, item];
					return service ? { serviceCart: next } : { cart: next };
				}),

			updateCartPrices: (prices) =>
				set((state) => {
					const patch = (c: CartItem) => ({ ...c, ...prices[c.lineId] });
					return { cart: state.cart.map(patch), serviceCart: state.serviceCart.map(patch) };
				}),

			replaceCartLine: (oldLineId, item) =>
				set((state) =>
					withList(state, oldLineId, (list) => {
						const others = list.filter((c) => c.lineId !== oldLineId);
						if (!others.some((c) => c.lineId === item.lineId)) {
							return list.map((c) => (c.lineId === oldLineId ? item : c));
						}
						return others.map((c) => (c.lineId === item.lineId ? mergeLines(c, item) : c));
					}),
				),

			removeFromCart: (lineId) =>
				set((state) => withList(state, lineId, (list) => list.filter((c) => c.lineId !== lineId))),

			incrementItem: (lineId) =>
				set((state) =>
					withList(state, lineId, (list) =>
						list.map((c) =>
							c.lineId === lineId && !countsFiles(c) && c.quantity < (c.maxPerOrder ?? Infinity)
								? { ...c, quantity: c.quantity + 1 }
								: c,
						),
					),
				),

			decrementItem: (lineId) =>
				set((state) =>
					withList(state, lineId, (list) =>
						list.flatMap((c) =>
							c.lineId !== lineId || countsFiles(c) ? [c] : c.quantity <= 1 ? [] : [{ ...c, quantity: c.quantity - 1 }],
						),
					),
				),

			clearCart: (kind) =>
				set({
					...(kind !== "service" && { cart: [], cartBusinessId: null, cartNote: "", cartDriverNote: "" }),
					...(kind !== "product" && { serviceCart: [], serviceBusinessId: null, serviceNote: "" }),
				}),

			cartTotal: () =>
				get().cart.reduce(
					(sum, item) => sum + cartItemUnitPrice(item) * item.quantity,
					0,
				),

			cartCount: () =>
				get().cart.reduce((sum, item) => sum + lineUnits(item.quantity, !!item.sale), 0),
		}),
		{
			name: "coco-app-storage",
			version: 2,
			// La versión 0 guardaba el carrito sin extras ni líneas: se descarta. La 1 guardaba las citas
			// en el mismo carrito que los productos: pasan a su propia lista.
			migrate: (persisted: any, version) => {
				if (version < 1) return { ...persisted, cart: [], cartBusinessId: null };
				if (version < 2 && persisted.cart?.[0]?.kind === "service") {
					return {
						...persisted,
						serviceCart: persisted.cart,
						serviceBusinessId: persisted.cartBusinessId,
						serviceNote: persisted.cartNote ?? "",
						cart: [],
						cartBusinessId: null,
						cartNote: "",
					};
				}
				return persisted;
			},
			storage: createJSONStorage(() => secureStorage),
			partialize: (state) => ({
				cartOwnerId: state.cartOwnerId,
				cart: state.cart,
				cartBusinessId: state.cartBusinessId,
				cartNote: state.cartNote,
				cartDriverNote: state.cartDriverNote,
				serviceCart: state.serviceCart,
				serviceBusinessId: state.serviceBusinessId,
				serviceNote: state.serviceNote,
				themeMode: state.themeMode,
				accessMode: state.accessMode,
			}),
		},
	),
);
