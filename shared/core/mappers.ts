import type { Tables } from "@coco/shared/core/database.types";
import { parseAddressParts } from "@coco/shared/utils/address";
import { measuredLine } from "@coco/shared/core/productOptions";
import type {
	Business,
	OpeningDay,
	ProductTag,
	WeeklySchedule,
	BusinessCategory,
	FulfillmentMode,
	PriceType,
	ProductKind,
	SaleUnit,
	PriceTier,
	AttachmentKind,
	AttachmentCount,
	ServicePlace,
	VehicleType,
	BusinessPlan,
	BusinessStatus,
	GeoLocation,
	RouteSnapshot,
	Order,
	OrderItem,
	OrderItemModifier,
	Product,
	Section,
	User,
} from "@coco/shared/core/entities";
import type {
	CancelledBy,
	DriverType,
	OrderStatus,
	OrderKind,
	ErrandType,
	ErrandPayment,
	PaymentStatus,
} from "@coco/shared/core/entities/Order";
import type {
	NotificationPrefs,
	UserStatus,
} from "@coco/shared/core/entities/User";
import type { RolesApp } from "@coco/shared/constants";

const toDate = (value: string | null | undefined): Date =>
	value ? new Date(value) : new Date();

const toOptionalDate = (value: string | null | undefined): Date | undefined =>
	value ? new Date(value) : undefined;

export const mapUser = (row: Tables<"users">): User => ({
	id: row.id,
	name: row.name ?? "",
	phone: row.phone ?? "",
	email: row.email ?? "",
	role: (row.role as RolesApp | null) ?? "business",
	status: (row.status as UserStatus | null) ?? "active",
	fcmToken: row.fcm_token ?? undefined,
	avatarUrl: row.avatar_url ?? undefined,
	notificationPrefs:
		(row.notification_prefs as NotificationPrefs | null) ?? {},
	lastActiveBusinessId: row.last_active_business_id ?? undefined,
	createdAt: toDate(row.created_at),
	updatedAt: toDate(row.updated_at),
});

export const mapBusiness = (row: Tables<"businesses">): Business => ({
	id: row.id,
	ownerId: row.ownerId,
	name: row.name,
	description: row.description ?? undefined,
	category: (row.category as BusinessCategory | null) ?? "food",
	address: row.address,
	addressParts: row.address_parts ? parseAddressParts(row.address_parts) : undefined,
	location: (row.location as unknown as GeoLocation | null) ?? {
		lat: 0,
		lng: 0,
	},
	phone: row.phone,
	logoUrl: row.logoUrl ?? undefined,
	coverUrl: row.coverUrl ?? undefined,
	isOpen: row.isOpen ?? false,
	fulfillmentModes: (row.fulfillment_modes as FulfillmentMode[]) ?? ["delivery"],
	servicePlaces: (row.service_places as ServicePlace[]) ?? ["at_business"],
	serviceSlotMinutes: row.service_slot_minutes ?? 60,
	serviceCapacity: row.service_capacity ?? 1,
	depositAmount: Number(row.deposit_amount ?? 0),
	depositRequired: row.deposit_required ?? true,
	depositHoldMinutes: row.deposit_hold_minutes ?? 60,
	depositRefundDays: row.deposit_refund_days ?? 1,
	preorderDepositPercent: row.preorder_deposit_percent ?? 0,
	acceptsCard: row.accepts_card ?? false,
	deliveryVehicles: (row.delivery_vehicles as VehicleType[] | null) ?? undefined,
	timezone: row.timezone ?? "America/Mexico_City",
	autoSchedule: row.autoSchedule ?? false,
	openingHours: (row.openingHours as unknown as OpeningDay[]) ?? [],
	alcoholAllowed: row.alcohol_allowed ?? false,
	ownDeliveryPricing: row.own_delivery_pricing ?? false,
	deliveryCost: row.deliveryCost ?? 0,
	freeShippingMin: row.free_shipping_min ?? undefined,
	freeShippingSponsor: (row.free_shipping_sponsor as "business" | "coco") ?? "business",
	prepTimeMinutes: row.prepTimeMinutes ?? 20,
	minOrder: row.minOrder ?? 0,
	plan: (row.plan as BusinessPlan | null) ?? "free",
	platformFee: row.platformFee ?? 0,
	status: (row.status as BusinessStatus | null) ?? "pending_approval",
	rating: row.rating ?? undefined,
	createdAt: toDate(row.createdAt),
	updatedAt: toDate(row.updatedAt),
});

export const mapSection = (
	row: Tables<"sections">,
	products: Product[] = [],
): Section => ({
	id: row.id,
	businessId: row.business_id ?? "",
	name: row.name,
	description: row.description ?? undefined,
	position: row.position ?? 0,
	isAvailable: row.is_available ?? true,
	visualizationType: row.visualization_type,
	scrollDirection: row.visualization_type === "grid" && row.scroll_direction === "horizontal" ? "horizontal" : "vertical",
	schedule: (row.schedule as unknown as WeeklySchedule | null) ?? null,
	createdAt: toDate(row.created_at),
	updatedAt: toDate(row.updated_at),
	products,
});

export const mapProduct = (
	row: Tables<"products"> & { product_variants?: Tables<"product_variants">[] | null },
	sectionIds: string[] = [],
	modifierGroupIds: string[] = [],
): Product => ({
	id: row.id,
	businessId: row.business_id,
	name: row.name,
	description: row.description ?? "",
	price: row.price,
	kind: row.kind as ProductKind,
	priceType: row.price_type as PriceType,
	durationMinutes: row.duration_minutes,
	imageUrl: row.show_image === false ? undefined : (row.image_url ?? undefined),
	showImage: row.show_image !== false,
	allowNote: row.allow_note === true,
	isAlcohol: row.is_alcohol === true,
	isAvailable: row.is_available,
	soldOutUntil: row.sold_out_until ? new Date(row.sold_out_until) : null,
	maxPerOrder: row.max_per_order,
	stock: row.stock ?? null,
	tags: row.tags as ProductTag[],
	compareAtPrice: row.compare_at_price,
	calories: row.calories,
	createdAt: toDate(row.created_at),
	updatedAt: toDate(row.updated_at),
	sectionIds,
	modifierGroupIds,
	saleUnit: (row.sale_unit ?? "piece") as SaleUnit,
	unitStep: Number(row.unit_step ?? 1),
	priceTiers: (Array.isArray(row.price_tiers) ? row.price_tiers : []) as unknown as PriceTier[],
	variantNames: row.variant_names ?? [],
	variants: [...(row.product_variants ?? [])]
		.sort((a, b) => a.position - b.position)
		.map((v) => ({
			id: v.id,
			value1: v.value1,
			value2: v.value2,
			price: v.price,
			stock: v.stock,
			imageUrl: v.image_url ?? undefined,
			isAvailable: v.is_available,
		})),
	extraImages: row.show_image === false ? [] : (row.extra_images ?? []),
	leadTimeHours: row.lead_time_hours,
	attachmentKind: row.attachment_kind as AttachmentKind | null,
	attachmentLabel: row.attachment_label,
	attachmentRequired: row.attachment_required,
	attachmentCount: row.attachment_count as AttachmentCount,
});

export type OrderItemRow = Tables<"order_items"> & {
	products?: { name: string; sale_unit?: string } | null;
};

const mapOrderModifiers = (raw: unknown): OrderItemModifier[] => {
	if (!Array.isArray(raw)) return [];
	return raw
		.filter(
			(m): m is Record<string, unknown> =>
				typeof m === "object" && m !== null,
		)
		.map((m) => ({
			groupId: typeof m.group === "string" ? m.group : undefined,
			name: typeof m.name === "string" ? m.name : "Extra",
			price: Number(m.price) || 0,
		}));
};

export const mapOrderItem = (row: OrderItemRow): OrderItem => {
	const modifiers = mapOrderModifiers(row.selected_modifiers);
	const modifiersTotal = modifiers.reduce((sum, m) => sum + m.price, 0);
	return {
		id: row.id,
		productId: row.product_id,
		productName: row.product_name ?? row.products?.name ?? "Producto",
		quantity: row.quantity,
		measured: measuredLine(row.product_name ?? "", row.quantity, row.products?.sale_unit as SaleUnit | undefined),
		unitPrice: row.price_at_order,
		variantId: row.variant_id ?? undefined,
		modifiers,
		note: row.note ?? undefined,
		attachmentLabel: row.attachment_label ?? undefined,
		attachmentPaths: row.attachment_paths ?? [],
		attachmentUnits: (row.attachment_units ?? []) as { pages: number; copies: number }[],
		subtotal: (row.price_at_order + modifiersTotal) * row.quantity,
	};
};

export const mapOrder = (
	row: Tables<"orders">,
	items: OrderItemRow[] = [],
	driverName?: string,
	offeredCount = 0,
): Order => ({
	id: row.id,
	kind: row.kind as OrderKind,
	businessId: row.business_id ?? "",
	status: row.status as OrderStatus,
	clientId: row.client_id,
	clientName: row.client_name ?? "Cliente",
	clientPhone: row.client_phone ?? "",
	hasAlcohol: row.has_alcohol === true,
	driverId: row.driver_id ?? undefined,
	driverName,
	driverType: (row.driver_type as DriverType | null) ?? undefined,
	items: items.map(mapOrderItem),
	offeredCount,
	notes: row.notes ?? undefined,
	driverNotes: row.driver_notes ?? undefined,
	deliveryAddress: row.delivery_address_text,
	deliveryLocation:
		(row.delivery_location as unknown as GeoLocation | null) ?? undefined,
	fulfillment: (row.fulfillment as FulfillmentMode) ?? "delivery",
	scheduledFor: toOptionalDate(row.scheduled_for),
	attachmentPath: row.attachment_path ?? undefined,
	servicePlace: (row.service_place as ServicePlace | null) ?? undefined,
	paymentMethod: row.payment_method === "card" ? "card" : "cash",
	cardPaidAt: toOptionalDate(row.card_paid_at),
	cardAmount: row.card_amount == null ? undefined : Number(row.card_amount),
	depositAmount: Number(row.deposit_amount ?? 0),
	depositDueAt: toOptionalDate(row.deposit_due_at),
	durationMinutes: row.duration_minutes ?? undefined,
	totalIsEstimate: row.total_is_estimate ?? false,
	depositPaidAt: toOptionalDate(row.deposit_paid_at),
	depositReportedAt: toOptionalDate(row.deposit_reported_at),
	depositProofUrl: row.deposit_proof_url ?? undefined,
	proposedFor: toOptionalDate(row.proposed_for),
	proposalNote: row.proposal_note ?? undefined,
	proposalExpiresAt: toOptionalDate(row.proposal_expires_at),
	noShow: row.no_show ?? false,
	pinRequired: row.pin_required ?? true,
	pinReleasedAt: toOptionalDate(row.pin_released_at),
	offerUntil: toOptionalDate(row.offer_until),
	reportAvailableAt: toOptionalDate(row.report_available_at),
	depositRefund: (row.deposit_refund as Order["depositRefund"] | null) ?? undefined,
	depositRefundDueAt: toOptionalDate(row.deposit_refund_due_at),
	refundEvidenceUrl: row.refund_evidence_url ?? undefined,
	minVehicle: (row.min_vehicle as VehicleType | null) ?? undefined,
	allowedVehicles: (row.allowed_vehicles as VehicleType[] | null) ?? undefined,
	vehicleId: row.vehicle_id ?? undefined,
	errandType: (row.errand_type as ErrandType | null) ?? undefined,
	errandDescription: row.errand_description ?? undefined,
	pickupAddress: row.pickup_address ?? undefined,
	pickupLocation:
		(row.pickup_location as unknown as GeoLocation | null) ?? undefined,
	errandPayment: (row.errand_payment as ErrandPayment | null) ?? undefined,
	advanceCollectedAt: toOptionalDate(row.advance_collected_at),
	cancelRequestedAt: toOptionalDate(row.cancel_requested_at),
	startedAt: toOptionalDate(row.started_at),
	routeSnapshot: (row.route_snapshot as unknown as RouteSnapshot | null) ?? undefined,
	subtotal: row.subtotal,
	deliveryCost: row.delivery_cost,
	driverFee: row.driver_fee ?? 0,
	driverFeeExtra: row.driver_fee_extra ?? 0,
	freeShipping: row.free_shipping ?? false,
	shippingSponsor: (row.shipping_sponsor as "business" | "coco" | null) ?? undefined,
	shippingCredit: row.shipping_credit ?? 0,
	platformFee: row.platform_fee,
	total: row.total,
	stampDiscount: Number(row.stamp_discount ?? 0),
	paymentStatus: row.payment_status as PaymentStatus,
	expiresAt: toOptionalDate(row.expires_at),
	cancelledBy: (row.cancelled_by as CancelledBy | null) ?? undefined,
	cancellationReason: row.cancellation_reason ?? undefined,
	createdAt: toDate(row.created_at),
	updatedAt: toDate(row.updated_at),
	deliveredAt: toOptionalDate(row.delivered_at),
	cashHandedAt: toOptionalDate(row.cash_handed_at),
	cashConfirmedAt: toOptionalDate(row.cash_confirmed_at),
	cashReportOpenAt: toOptionalDate(row.cash_report_open_at),
});
