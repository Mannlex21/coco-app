import { useCallback, useEffect, useRef } from "react";
import { AppState } from "react-native";
import type { SupabaseClient } from "@supabase/supabase-js";
import { StorageRepository } from "@coco/shared/infrastructure/supabase/StorageRepository";
import { mapOrder, type OrderItemRow } from "@coco/shared/core/mappers";
import type { Business, ErrandPayment, ErrandType, Order } from "@coco/shared/core/entities";
import type { PriceTier } from "@coco/shared/core/entities/Product";
import type { Tables } from "@coco/shared/core/database.types";
import { TABLES } from "@coco/shared/constants";
import { useAppStore, cartItemUnitPrice, countsFiles, type CartItem, type CartPricePatch } from "@coco/shared/hooks/useAppStore";
import { useOrderStore } from "@coco/shared/hooks/useOrderStore";
import { useSupabaseContext } from "@coco/shared/providers/SupabaseContext";
import { onRejoin } from "@coco/shared/utils/onRejoin";
import { changedSinceSent, rememberSent } from "@coco/shared/utils/previousOrder";
import { useClientStore } from "@/hooks/useClientStore";

const ORDER_SELECT = "*, order_items(*, products(name, sale_unit))";
const HISTORY_LIMIT = 100;

type OrderRow = Tables<"orders"> & { order_items: OrderItemRow[] | null };

// Pedidos del cliente: de negocio (kind = business) y mandados (kind = errand, sin negocio).
const hydrate = async (supabase: SupabaseClient, rows: OrderRow[]): Promise<Order[]> => {
	const businessIds = [...new Set(rows.map((r) => r.business_id).filter(Boolean))] as string[];
	const driverIds = [...new Set(rows.map((r) => r.driver_id).filter(Boolean))] as string[];

	const [biz, drv] = await Promise.all([
		businessIds.length
			? supabase
					.from("businesses")
					.select("id, name, phone, timezone, logoUrl, deposit_refund_days")
					.in("id", businessIds)
			: Promise.resolve({ data: [], error: null }),
		driverIds.length
			? supabase.from("users").select("id, name, phone").in("id", driverIds)
			: Promise.resolve({ data: [], error: null }),
	]);
	if (biz.error) throw biz.error;
	if (drv.error) throw drv.error;

	useClientStore.getState().merge(
		Object.fromEntries(
			(biz.data ?? []).map((b: any) => [
				b.id,
				{
					name: b.name,
					phone: b.phone ?? "",
					timezone: b.timezone ?? "America/Mexico_City",
					logoUrl: b.logoUrl ?? undefined,
					depositRefundDays: b.deposit_refund_days ?? 1,
				},
			]),
		),
		Object.fromEntries(
			(drv.data ?? []).map((d: any) => [d.id, { name: d.name ?? "Repartidor", phone: d.phone ?? "" }]),
		),
	);

	const names = new Map((drv.data ?? []).map((d: any) => [d.id, d.name ?? ""]));
	return rows.map((row) =>
		mapOrder(row, row.order_items ?? [], row.driver_id ? names.get(row.driver_id) : undefined),
	);
};

/**
 * Mantiene el store de pedidos del cliente sincronizado: carga inicial, Realtime (orders y
 * order_items, filtrados por RLS) y recarga al volver a primer plano. Montar una vez en el
 * navegador principal.
 */
export const useClientSync = () => {
	const supabase = useSupabaseContext();
	const userId = useAppStore((state) => state.user?.id);
	const setOrders = useOrderStore((state) => state.setOrders);
	const upsertOrder = useOrderStore((state) => state.upsertOrder);

	const fetchAll = useCallback(async () => {
		if (!userId) return;
		try {
			const { data, error } = await supabase
				.from(TABLES.ORDERS)
				.select(ORDER_SELECT)
				.eq("client_id", userId)
				.order("created_at", { ascending: false })
				.limit(HISTORY_LIMIT);
			if (error) throw error;
			setOrders(await hydrate(supabase, (data ?? []) as unknown as OrderRow[]));
		} catch (err) {
			console.error("Error cargando pedidos:", err);
		} finally {
			useClientStore.getState().setLoaded(true);
		}
	}, [supabase, userId, setOrders]);

	const refreshOne = useCallback(
		async (orderId: string) => {
			if (!userId) return;
			const { data, error } = await supabase
				.from(TABLES.ORDERS)
				.select(ORDER_SELECT)
				.eq("id", orderId)
				.eq("client_id", userId)
				.maybeSingle();
			if (error) throw error;
			if (!data) return;
			const [order] = await hydrate(supabase, [data as unknown as OrderRow]);
			upsertOrder(order);
		},
		[supabase, upsertOrder, userId],
	);

	// Los handlers cambian de identidad en cada render; la suscripción no debe reiniciarse.
	const handlers = useRef({ fetchAll, refreshOne });
	useEffect(() => {
		handlers.current = { fetchAll, refreshOne };
	});

	useEffect(() => {
		if (!userId) return;
		handlers.current.fetchAll();

		const safeRefresh = (orderId: string) =>
			handlers.current.refreshOne(orderId).catch((err) => console.error("Error actualizando pedido:", err));

		const channel = supabase
			.channel(`client-orders:${userId}`)
			.on(
				"postgres_changes",
				{ event: "*", schema: "public", table: TABLES.ORDERS, filter: `client_id=eq.${userId}` },
				(payload) => {
					if (payload.eventType !== "DELETE") safeRefresh((payload.new as { id: string }).id);
				},
			)
			.subscribe(onRejoin(() => handlers.current.fetchAll()));

		const appStateSub = AppState.addEventListener("change", (state) => {
			if (state === "active") handlers.current.fetchAll();
		});

		return () => {
			appStateSub.remove();
			supabase.removeChannel(channel);
		};
	}, [supabase, userId]);
};

export interface NewOrderInput {
	business: Business;
	cart: CartItem[];
	fulfillment: "delivery" | "pickup";
	address: string;
	/** Dirección guardada de entrega (obligatoria a domicilio: la base valida su municipio con el alcance). */
	addressId: string | null;
	notes: string;
	/** Ubicación de la dirección de entrega (si se guardó con GPS): el repartidor calcula su distancia con ella. */
	location?: { lat: number; lng: number } | null;
	/** Nota para el repartidor (solo a domicilio). */
	driverNotes?: string;
	/** Marca de la solicitud: se reutiliza en los reintentos para no crear el pedido dos veces. */
	requestId?: string;
	/** Encargo: fecha y hora en que se quiere. */
	scheduledFor?: Date | null;
	/** Rutas privadas de los archivos ya subidos, por línea del carrito. */
	attachmentPaths?: Record<string, string[]>;
	paymentMethod?: "cash" | "card";
	/** Usar el premio de la tarjeta de sellos; el monto lo pone la base. */
	useReward?: boolean;
}

export interface NewBookingInput {
	business: Business;
	cart: CartItem[];
	at: Date;
	place: "at_business" | "at_client";
	address: string;
	notes: string;
	requestId?: string;
	/** Punto de la dirección del cliente (citas a domicilio). */
	location?: { lat: number; lng: number } | null;
	useReward?: boolean;
}

const NO_LOCATION = { lat: 0, lng: 0 };

/** Los precios del carrito ya no coinciden con el catálogo; trae los vigentes por línea. */
type OfferedModifiers = {
	modifier_groups: { id: string; modifier_group_options: { modifier_options: { id: string; name: string; extra_price: number | null } | null }[] } | null;
}[];

/** Los extras del carrito con el precio de hoy; el que ya no exista se deja igual (la base lo rechaza por su nombre). */
const currentModifiers = (chosen: CartItem["modifiers"], offered: OfferedModifiers) =>
	chosen.map((m) => {
		const option = offered
			.flatMap((pm) => (pm.modifier_groups && (!m.groupId || pm.modifier_groups.id === m.groupId) ? pm.modifier_groups.modifier_group_options : []))
			.map((link) => link.modifier_options)
			.find((o) => o && (m.optionId ? o.id === m.optionId : o.name === m.name));
		return option ? { ...m, price: Number(option.extra_price ?? 0) } : m;
	});

export class PriceChangedError extends Error {
	constructor(public prices: Record<string, CartPricePatch>) {
		super("Los precios cambiaron");
		this.name = "PriceChangedError";
	}
}

/** El intento anterior sí había llegado, con datos distintos a los de ahora. */
export class PreviousOrderError extends Error {
	constructor(public orderId: string) {
		super("Tu pedido anterior sí llegó");
		this.name = "PreviousOrderError";
	}
}

export const PREVIOUS_ORDER_DIALOG = {
	title: "Tu pedido anterior sí llegó",
	message: "Quedó como lo enviaste la primera vez. Si quieres cambiarlo, cancélalo y envíalo de nuevo.",
	intent: "warning" as const,
};

export const useClientActions = () => {
	const supabase = useSupabaseContext();
	const userId = useAppStore((state) => state.user?.id);
	const clearCart = useAppStore((state) => state.clearCart);
	const upsertOrder = useOrderStore((state) => state.upsertOrder);

	const reload = useCallback(
		async (orderId: string) => {
			if (!userId) return;
			const { data, error } = await supabase
				.from(TABLES.ORDERS)
				.select(ORDER_SELECT)
				.eq("id", orderId)
				.eq("client_id", userId)
				.maybeSingle();
			if (error) throw error;
			if (!data) return;
			const [order] = await hydrate(supabase, [data as unknown as OrderRow]);
			upsertOrder(order);
		},
		[supabase, upsertOrder, userId],
	);

	// Compara el carrito con el catálogo actual antes de crear nada: la base rechaza productos
	// pausados o agotados, pero hacerlo después dejaría un pedido sin artículos.
	// Un negocio cerrado no recibe pedidos de envío ni recoger aunque el carrito se haya armado
	// con él abierto; las citas sí, porque se agendan para otro día (la base valida el horario).
	const assertCartIsCurrent = async (cart: CartItem[], businessId: string, fulfillment: Order["fulfillment"], scheduled = false) => {
		// Un encargo se programa: no importa si el negocio está cerrado ahora.
		if (fulfillment !== "service" && !scheduled) {
			const { data: biz, error: bizError } = await supabase
				.from(TABLES.BUSINESSES)
				.select("isOpen")
				.eq("id", businessId)
				.maybeSingle();
			if (bizError) throw bizError;
			if (!biz?.isOpen) {
				throw new Error("El negocio cerró y ya no recibe pedidos. Intenta de nuevo cuando abra.");
			}
		}
		const { data, error } = await supabase
			.from("products")
			.select("id, name, price, price_tiers, is_available, sold_out_until, max_per_order, stock, product_variants(id, price, stock, is_available), product_modifiers(modifier_groups(id, modifier_group_options(modifier_options(id, name, extra_price))))")
			.in("id", cart.map((c) => c.productId));
		if (error) throw error;
		const byId = new Map((data ?? []).map((p) => [p.id, p]));
		for (const item of cart) {
			const p = byId.get(item.productId);
			const soldOut = p?.sold_out_until && new Date(p.sold_out_until).getTime() > Date.now();
			if (!p || !p.is_available || soldOut) {
				throw new Error(`${item.productName} ya no está disponible. Quítalo del carrito para continuar.`);
			}
			const variant = p.product_variants.find((v) => v.id === item.variantId);
			if (p.product_variants.length > 0 && !variant?.is_available) {
				throw new Error(`${item.productName} ya no está disponible. Quítalo del carrito y elige otra opción.`);
			}
			const stock = variant ? variant.stock : p.stock;
			if (stock != null && item.quantity > stock) {
				throw new Error(
					stock === 0
						? `${item.productName} se agotó. Quítalo del carrito para continuar.`
						: `${item.productName} solo tiene ${stock} disponibles.`,
				);
			}
			// El máximo es del producto: cuentan todos sus renglones.
			const units = cart.filter((c) => c.productId === item.productId).reduce((n, c) => n + c.quantity, 0);
			if (p.max_per_order != null && units > p.max_per_order) {
				throw new Error(`${item.productName} permite máximo ${p.max_per_order} por pedido.`);
			}
		}
		// Precios que el negocio cambió desde que se armó el carrito: no se crea nada y se avisa con los nuevos.
		const changed: Record<string, CartPricePatch> = {};
		for (const item of cart) {
			const p = byId.get(item.productId)!;
			const own = p.product_variants.find((v) => v.id === item.variantId)?.price;
			const price = Number(own ?? p.price);
			const tiers = own == null ? (p.price_tiers as unknown as PriceTier[]) : [];
			const tiersChanged = tiers.map((t) => `${t.min}:${t.price}`).join() !== (item.priceTiers ?? []).map((t) => `${t.min}:${t.price}`).join();
			const modifiers = currentModifiers(item.modifiers, p.product_modifiers);
			const extrasChanged = modifiers.some((m, i) => m.price !== item.modifiers[i].price);
			if (price !== item.productPrice || tiersChanged || extrasChanged) changed[item.lineId] = { productPrice: price, priceTiers: tiers, modifiers };
		}
		if (Object.keys(changed).length > 0) throw new PriceChangedError(changed);
	};

	/** Si se reintenta con otros datos y el intento anterior llegó, no se da por enviado lo de ahora. */
	const checkPrevious = async (requestId: string, data: unknown) => {
		if (changedSinceSent(requestId, data)) {
			const { data: previous, error } = await supabase
				.from(TABLES.ORDERS)
				.select("id, kind, fulfillment, order_items(id)")
				.eq("client_id", userId!)
				.eq("request_id", requestId)
				.maybeSingle();
			if (error) throw error;
			if (previous) {
				// Un pedido que quedó sin artículos no sirve: se descarta y se envía el de ahora.
				if (previous.kind === "business" && previous.order_items.length === 0) {
					const { error: discardError } = await supabase.rpc("discard_empty_order", { p_order_id: previous.id });
					if (discardError) throw discardError;
				} else {
					await reload(previous.id);
					throw new PreviousOrderError(previous.id);
				}
			}
		}
		rememberSent(requestId, data);
	};

	const createOrder = async ({ business, cart, fulfillment, address, addressId, location, notes, driverNotes = "", requestId, scheduledFor = null, attachmentPaths = {}, paymentMethod = "cash", useReward = false }: NewOrderInput) => {
		if (!userId) throw new Error("Sesión no válida");
		await assertCartIsCurrent(cart, business.id, fulfillment, !!scheduledFor);

		if (requestId) await checkPrevious(requestId, { business: business.id, cart, fulfillment, address, addressId, location, notes, driverNotes, scheduledFor, paymentMethod, useReward });

		const subtotal = cart.reduce((sum, i) => sum + cartItemUnitPrice(i) * i.quantity, 0);

		// El envío (y si es gratis) lo fija la base al crear el pedido; aquí solo van los productos.
		const { data: order, error: orderError } = await supabase
			.from(TABLES.ORDERS)
			.insert({
				business_id: business.id,
				client_id: userId,
				// En recoger en tienda la base pone la dirección del negocio.
				delivery_address_text: fulfillment === "delivery" ? address.trim() : business.address,
				address_id: fulfillment === "delivery" ? addressId : null,
				delivery_location: (fulfillment === "delivery" && location) || NO_LOCATION,
				subtotal,
				delivery_cost: 0,
				platform_fee: 0,
				total: subtotal,
				status: "pending",
				payment_status: "pending",
				fulfillment,
				notes: notes.trim() || null,
				driver_notes: fulfillment === "delivery" ? driverNotes.trim() || null : null,
				request_id: requestId,
				payment_method: paymentMethod,
				// Solo cuando se pide: así la app sirve aunque la base aún no tenga la columna.
				...(useReward && { use_reward: true }),
				scheduled_for: scheduledFor?.toISOString() ?? null,
				// El negocio con una app anterior solo ve este: va el primer archivo del pedido.
				attachment_path: Object.values(attachmentPaths)[0]?.[0] ?? null,
			})
			.select("id")
			.single();

		let orderId: string;
		let alreadyHasItems = false;
		if (orderError) {
			// 23505: esta misma solicitud ya se creó (el primer intento llegó aunque la app no vio la respuesta).
			if (orderError.code !== "23505" || !requestId) throw orderError;
			const { data: existing, error: lookupError } = await supabase
				.from(TABLES.ORDERS)
				.select("id")
				.eq("client_id", userId)
				.eq("request_id", requestId)
				.single();
			if (lookupError) throw lookupError;
			orderId = existing.id;
			const { count } = await supabase
				.from(TABLES.ORDER_ITEMS)
				.select("id", { count: "exact", head: true })
				.eq("order_id", orderId);
			alreadyHasItems = (count ?? 0) > 0;
		} else {
			orderId = order.id;
		}

		const { error: itemsError } = alreadyHasItems ? { error: null } : await supabase.from(TABLES.ORDER_ITEMS).insert(
			cart.map((i) => ({
				order_id: orderId,
				product_id: i.productId,
				product_name: i.productName,
				quantity: i.quantity,
				price_at_order: i.productPrice,
				variant_id: i.variantId ?? null,
				selected_modifiers: i.modifiers.map((m) => ({ name: m.name, price: m.price, group: m.groupId })),
				note: i.note ?? null,
				attachment_paths: attachmentPaths[i.lineId] ?? [],
				// Mismo orden que las rutas; la base comprueba que la cantidad cuadre.
				attachment_units: countsFiles(i) ? i.attachments!.map((a) => ({ pages: i.countBy === "page" ? a.pages! : 1, copies: a.copies ?? 1 })) : [],
			})),
		);
		if (itemsError) {
			// Sin artículos el pedido no sirve: se descarta para que no quede pendiente hasta vencer.
			await supabase.rpc("discard_empty_order", { p_order_id: orderId });
			throw itemsError;
		}

		// Con tarjeta el carrito se vacía hasta que el cargo pasa (lo hace la pantalla de confirmación).
		if (paymentMethod !== "card") clearCart("product");
		await reload(orderId);
		return orderId;
	};

	// Las citas se crean solo con book_service: la base calcula precio y duración desde los servicios.
	const bookService = async ({ business, cart, at, place, address, notes, requestId, location, useReward = false }: NewBookingInput) => {
		await assertCartIsCurrent(cart, business.id, "service");
		if (requestId) await checkPrevious(requestId, { business: business.id, cart, at, place, address, location, notes, useReward });
		const { data, error } = await supabase.rpc("book_service", {
			p_business: business.id,
			p_items: cart.map((i) => ({ product_id: i.productId, quantity: i.quantity })),
			p_scheduled_for: at.toISOString(),
			p_place: place,
			p_address: place === "at_client" ? address.trim() : business.address,
			p_location: (place === "at_client" && location) || NO_LOCATION,
			p_notes: notes.trim() || undefined,
			p_request_id: requestId,
			...(useReward && { p_use_reward: true }),
		});
		if (error) throw error;
		clearCart("service");
		await reload(data as string);
		return data as string;
	};

	// Devuelve 'pending' (se le devolverá el apartado), 'forfeited' (lo pierde) o 'none'.
	const cancelService = async (orderId: string, reason?: string) => {
		const { data, error } = await supabase.rpc("client_cancel_service", {
			p_order_id: orderId,
			p_reason: reason,
		});
		if (error) throw error;
		await reload(orderId);
		return data as "pending" | "forfeited" | "none";
	};

	// "Ya deposité": sube la foto del comprobante y avisa al negocio para que confirme el apartado.
	const reportDeposit = async (orderId: string, proofUri: string) => {
		if (!userId) throw new Error("Sesión no válida");
		const { url, error: uploadError } = await new StorageRepository(supabase).uploadPrivateImage(
			proofUri,
			"customers",
			userId,
			["deposits", orderId],
		);
		if (uploadError || !url) throw new Error(uploadError ?? "No se pudo subir el comprobante.");
		const { error } = await supabase.rpc("client_report_deposit", { p_order_id: orderId, p_proof_url: url });
		if (error) throw error;
		await reload(orderId);
	};

	// Respuesta al nuevo horario que propuso el negocio. Rechazarlo cancela la cita y el negocio devuelve el apartado.
	const respondReschedule = async (orderId: string, accept: boolean) => {
		const { data, error } = await supabase.rpc("client_respond_reschedule", { p_order_id: orderId, p_accept: accept });
		if (error) throw error;
		await reload(orderId);
		return data as string;
	};

	const reportService = async (orderId: string, reason: string) => {
		const { error } = await supabase.rpc("client_report_service", { p_order_id: orderId, p_reason: reason });
		if (error) throw error;
	};

	const rateOrder = async (
		orderId: string,
		driverRating: number | null,
		businessRating: number,
		title?: string,
		comment?: string,
	) => {
		const { error } = await supabase.rpc("rate_order", {
			p_order_id: orderId,
			p_driver_rating: driverRating as number,
			p_business_rating: businessRating,
			p_title: title?.trim() || undefined,
			p_comment: comment?.trim() || undefined,
		});
		if (error) throw error;
	};

	interface NewErrandInput {
		type: ErrandType;
		description: string;
		pickupAddress: string;
		/** Clave de zona ("Estado|Municipio" o "Estado|Municipio|Localidad") donde se hace (la base ofrece el mandado solo a quien cubre origen y entrega). */
		pickupMunicipality: string;
		deliveryAddress: string;
		/** Puntos marcados en el mapa, si los hay. */
		pickupLocation?: { lat: number; lng: number } | null;
		deliveryLocation?: { lat: number; lng: number } | null;
		/** Dirección guardada donde se entrega (la base exige que tenga municipio). */
		deliveryAddressId: string;
		payment: ErrandPayment;
		advance: number;
		fee: number;
		minVehicle?: string;
		requestId?: string;
		/** Con espera: minutos que autoriza. */
		waitMax?: number;
		/** Flete: datos de la carga y rutas privadas de sus fotos. */
		freight?: { items: string; count: number; floors: number; helper: boolean };
		freightPhotos?: string[];
		/** Lugares extra (varias paradas). */
		places?: { address: string; municipality: string; location?: { lat: number; lng: number } }[];
		/** La tarifa se paga con tarjeta cuando un repartidor toma el mandado. */
		card?: boolean;
	}

	// La base valida tipo, tarifa mínima, tope del dinero y mandados abiertos (create_errand).
	const createErrand = async (e: NewErrandInput) => {
		// Las fotos se suben con nombre nuevo en cada intento: solo cuenta cuántas son.
		if (e.requestId) await checkPrevious(e.requestId, { ...e, freightPhotos: e.freightPhotos?.length });
		const { data, error } = await supabase.rpc("create_errand", {
			p_type: e.type,
			p_description: e.description.trim(),
			p_pickup_address: e.pickupAddress.trim(),
			p_pickup_location: e.pickupLocation ?? NO_LOCATION,
			p_delivery_address: e.deliveryAddress.trim(),
			p_delivery_location: e.deliveryLocation ?? NO_LOCATION,
			p_payment: e.payment,
			p_advance: e.advance,
			p_fee: e.fee,
			p_min_vehicle: e.minVehicle,
			p_request_id: e.requestId,
			p_delivery_address_id: e.deliveryAddressId,
			p_pickup_municipality: e.pickupMunicipality,
			p_wait_max: e.waitMax,
			p_freight: e.freight,
			p_freight_photos: e.freightPhotos,
			p_places: e.places,
			p_card: e.card,
		});
		if (error) throw error;
		await reload(data as string);
		return data as string;
	};

	// Libre antes de iniciar; después la base exige un motivo del catálogo (p_code) y decide el resultado.
	const cancelErrand = async (orderId: string, reason: string, code?: string) => {
		const { data, error } = await supabase.rpc("cancel_errand", { p_order_id: orderId, p_reason: reason, p_code: code });
		if (error) throw error;
		await reload(orderId);
		return data as "cancelled" | "requested" | "review";
	};

	const cancelOrder = async (orderId: string, reason: string, code?: string) => {
		const { data, error } = await supabase.rpc("client_cancel_order", { p_order: orderId, p_reason: reason, p_code: code });
		if (error) throw error;
		await reload(orderId);
		return data as "cancelled" | "requested" | "review";
	};

	const reportErrand = async (orderId: string, note: string) => {
		const { error } = await supabase.rpc("client_report_errand", { p_order: orderId, p_note: note });
		if (error) throw error;
	};

	const respondCounteroffer = async (counterofferId: string, orderId: string, accept: boolean) => {
		const { error } = await supabase.rpc("client_respond_counteroffer", {
			p_counteroffer_id: counterofferId,
			p_accept: accept,
		});
		if (error) throw error;
		await reload(orderId);
	};

	const fetchPin = async (orderId: string) => {
		const { data, error } = await supabase.rpc("my_order_pin", { p_order_id: orderId });
		if (error) throw error;
		return (data as string | null) ?? null;
	};

	// El cliente libera el código de su mandado: el repartidor entrega sin pedírselo a quien recibe.
	const releaseErrandPin = async (orderId: string) => {
		const { error } = await supabase.rpc("client_release_errand_pin", { p_order_id: orderId });
		if (error) throw error;
		await reload(orderId);
	};

	return { releaseErrandPin, createOrder, bookService, createErrand, cancelErrand, cancelOrder, reportErrand, respondCounteroffer, cancelService, reportService, reportDeposit, respondReschedule, rateOrder, fetchPin, reload };
};
