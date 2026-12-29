import { supabase } from "@/infrastructure/supabase/config";

// Toda la administración pasa por funciones app_admin_* de la base: cada una vuelve a
// comprobar que quien llama es administrador (migración 4400), así que esta capa solo
// tipa y traduce errores.

async function call<T>(fn: string, args: Record<string, unknown> = {}): Promise<T> {
	const { data, error } = await supabase.rpc(fn, args);
	if (error) throw new Error(error.message);
	return data as T;
}

// ---------------------------------------------------------------- tipos

export interface DashboardStats {
	businesses_active: number;
	businesses_pending: number;
	businesses_suspended: number;
	clients: number;
	owners: number;
	drivers: number;
	drivers_online: number;
	users_suspended: number;
	reports_open: number;
	client_reports_open: number;
	orders_today: number;
	orders_active: number;
	orders_7d: number;
	delivered_7d: number;
	gmv_7d: number;
	fees_7d: number;
	debt_total: number;
	businesses_in_debt: number;
}

export type BusinessStatus = "pending_approval" | "active" | "suspended" | "inactive";
export type BusinessSort = "recent" | "debt" | "orders" | "name";

export interface AdminBusiness {
	id: string;
	name: string;
	category: string | null;
	status: BusinessStatus;
	phone: string;
	address: string;
	owner_id: string;
	owner_name: string | null;
	owner_email: string | null;
	is_open: boolean;
	weekly_debt: number;
	total_orders: number;
	rating: number;
	logo_url: string | null;
	created_at: string | null;
}

export interface BusinessDetail {
	id: string;
	name: string;
	description: string | null;
	category: string | null;
	status: BusinessStatus;
	phone: string;
	address: string;
	logo_url: string | null;
	cover_url: string | null;
	is_open: boolean;
	fulfillment_modes: string[];
	plan: string | null;
	timezone: string;
	rating: number | null;
	weekly_debt: number;
	own_delivery_pricing: boolean;
	free_shipping_min: number | null;
	free_shipping_sponsor: "business" | "coco";
	last_payment_date: string | null;
	payment_deadline: string | null;
	deposit_amount: number;
	min_order: number;
	created_at: string | null;
	owner: {
		id: string;
		name: string | null;
		email: string | null;
		phone: string | null;
		status: string | null;
	};
	orders_total: number;
	orders_delivered: number;
	orders_cancelled: number;
	orders_30d: number;
	sales_30d: number;
	fees_total: number;
	drivers_linked: number;
	products: number;
}

export type UserRole = "client" | "business" | "driver" | "admin";
export type UserStatus = "active" | "suspended";

export interface AdminUser {
	id: string;
	name: string | null;
	email: string | null;
	phone: string | null;
	role: UserRole;
	/** 'partial': la cuenta está activa pero algún rol suspendido (solo en el listado). */
	status: UserStatus | "partial";
	avatar_url: string | null;
	created_at: string | null;
	is_online: boolean;
	orders_count: number;
	/** Todos los roles de la cuenta (una misma cuenta puede ser cliente, negocio y repartidor). Solo en el listado. */
	roles?: UserRole[];
	/** Aprobación como repartidor (null si no lo es). Solo en el listado. */
	driver_approval?: "pending" | "approved" | "rejected" | null;
}

export type ReportStatus = "open" | "upheld" | "dismissed";

export interface ServiceReport {
	report_id: string;
	order_id: string;
	business_id: string;
	business_name: string;
	client_name: string | null;
	client_phone: string | null;
	deposit_amount: number;
	deposit_refund: string | null;
	refund_evidence_url: string | null;
	reason: string;
	status: ReportStatus;
	admin_note: string | null;
	sanction_amount: number;
	created_at: string;
	resolved_at: string | null;
}

/** Reporte de un negocio contra un cliente que no asistió a una cita sin apartado. */
export interface ClientReport {
	report_id: string;
	order_id: string;
	business_id: string;
	business_name: string;
	client_id: string;
	client_name: string | null;
	client_phone: string | null;
	scheduled_for: string | null;
	reason: string;
	evidence_urls: string[];
	status: ReportStatus;
	action: "warning" | "suspend" | null;
	admin_note: string | null;
	/** Reportes anteriores del mismo cliente que ya procedieron (reincidencia). */
	prior_upheld: number;
	created_at: string;
	resolved_at: string | null;
}

/** Reporte de dinero de la rendición del efectivo (repartidor independiente ↔ negocio). */
export interface CashReport {
	report_id: string;
	order_id: string;
	business_name: string | null;
	driver_name: string | null;
	reporter_role: "driver" | "business";
	kind: "amount_differs" | "no_cash" | "other";
	note: string | null;
	/** Lo que el repartidor debe entregar: total del pedido menos su tarifa. */
	cash_due: number;
	driver_fee: number;
	total: number;
	cash_handed_at: string | null;
	delivered_at: string | null;
	status: "open" | "settled" | "dismissed";
	admin_note: string | null;
	created_at: string;
	resolved_at: string | null;
}

export interface AdminOrder {
	id: string;
	status: string;
	kind: string;
	fulfillment: string;
	business_name: string | null;
	client_name: string | null;
	driver_name: string | null;
	total: number;
	platform_fee: number;
	payment_status: string;
	created_at: string | null;
	/** La entrega conviene revisarla: lejos del punto o sin ubicación. */
	needs_review: boolean;
	/** Metros entre el punto marcado y donde se entregó; null si no se pudo medir. */
	review_distance_m: number | null;
	payment_method: string;
	pin_required: boolean;
	pin_released: boolean;
	own_driver: boolean;
	/** El repartidor capturó el PIN (no cuenta un cierre automático). */
	pin_confirmed: boolean;
	/** Quién respondería a un contracargo, según los términos. null si no se ha entregado. */
	liability: ChargebackParty | "review" | null;
}

export type ChargebackParty = "coco" | "business" | "driver";

export interface Chargeback {
	payment_id: string;
	order_id: string;
	business_name: string | null;
	driver_name: string | null;
	amount: number;
	status: "open" | "won" | "review" | ChargebackParty;
	suggested: ChargebackParty | "review";
	charged: number;
	created_at: string;
}

export const listChargebacks = () => call<Chargeback[]>("app_admin_chargebacks", {});

/** En disputa: "won" o "lost". Perdido sin regla clara: quién lo paga. */
export const resolveChargeback = (paymentId: string, who: "won" | "lost" | ChargebackParty) =>
	call<string>("app_admin_resolve_chargeback", { p_payment_id: paymentId, p_who: who });

export interface Revenue {
	services: {
		business_id: string;
		business_name: string;
		appointments: number;
		deposits: number;
		commission: number;
	}[];
	commission_total: number;
	shipping_credits_total: number;
	orders_delivered: number;
	sales_total: number;
	fees_total: number;
}

export interface PlatformSetting {
	key: string;
	value: number;
	description: string;
	updated_at: string;
	label: string;
	kind: "bool" | "int" | "money" | "percent";
	min_value: number;
	max_value: number;
}

export interface AuditEntry {
	id: string;
	admin_name: string;
	action: string;
	target_type: string;
	target_id: string | null;
	detail: Record<string, unknown>;
	created_at: string;
}

export interface CategoryGroup {
	id: string;
	title: string;
	position: number;
	active: boolean;
}

export interface Category {
	id: string;
	label: string;
	group_id: string;
	position: number;
	active: boolean;
	default_fulfillment_modes: string[];
	default_service_places: string[];
}

export interface VehicleType {
	id: string;
	label: string;
	description: string;
	icon: string;
	rank: number;
	requires_plate: boolean;
	allows_freight: boolean;
	active: boolean;
}

export const PAGE_SIZE = 30;

// ---------------------------------------------------------------- lecturas

export const getDashboard = async () => {
	const [stats, content, reviews] = await Promise.all([
		call<DashboardStats>("app_admin_dashboard"),
		// Si la base aún no tiene los reportes, el resumen sigue funcionando.
		// shortcut: cuentan la primera página (hasta 30); sumarlos a app_admin_dashboard si las colas crecen.
		listContentReports().catch(() => []),
		listReviewReports().catch(() => []),
	]);
	return { ...stats, content_reports_open: content.length, review_reports_open: reviews.length };
};

export const listBusinesses = (a: {
	search?: string;
	status?: BusinessStatus | null;
	sort?: BusinessSort;
	offset?: number;
	limit?: number;
}) =>
	call<AdminBusiness[]>("app_admin_businesses", {
		p_search: a.search?.trim() || null,
		p_status: a.status ?? null,
		p_sort: a.sort ?? "recent",
		p_limit: a.limit ?? PAGE_SIZE,
		p_offset: a.offset ?? 0,
	});

export const getBusinessDetail = (id: string) =>
	call<BusinessDetail>("app_admin_business_detail", { p_id: id });

export const listUsers = (a: {
	search?: string;
	role?: UserRole | null;
	status?: UserStatus | null;
	offset?: number;
	limit?: number;
}) =>
	call<AdminUser[]>("app_admin_users", {
		p_search: a.search?.trim() || null,
		p_role: a.role ?? null,
		p_status: a.status ?? null,
		p_limit: a.limit ?? PAGE_SIZE,
		p_offset: a.offset ?? 0,
	});

export interface DriverEarnings {
	driver_id: string;
	name: string;
	phone: string | null;
	deliveries: number;
	earned: number;
}

export const getDriverEarnings = () => call<DriverEarnings[]>("app_admin_driver_earnings");

export const getUser = async (id: string) => {
	const rows = await call<AdminUser[]>("app_admin_user_detail", { p_id: id });
	if (!rows.length) throw new Error("No se encontró la cuenta.");
	return rows[0];
};

export const listReports = (status: ReportStatus | null, offset = 0) =>
	call<ServiceReport[]>("app_admin_reports", {
		p_status: status,
		p_limit: PAGE_SIZE,
		p_offset: offset,
	});

export const listClientReports = (status: ReportStatus | null, offset = 0) =>
	call<ClientReport[]>("app_admin_client_reports", {
		p_status: status,
		p_limit: PAGE_SIZE,
		p_offset: offset,
	});

export interface ReviewReport {
	review_id: string;
	business_name: string | null;
	author_name: string | null;
	title: string | null;
	comment: string | null;
	reasons: string;
	reports: number;
	created_at: string;
}

export const listReviewReports = (offset = 0) =>
	call<ReviewReport[]>("app_admin_review_reports", { p_limit: PAGE_SIZE, p_offset: offset });

export const resolveReviewReport = (reviewId: string, remove: boolean) =>
	call<void>("app_admin_resolve_review_report", { p_review_id: reviewId, p_remove: remove });

// ---------------------------------------------------------------- moderación del catálogo

export interface ContentReport {
	business_id: string;
	business_name: string;
	/** null: el reporte es del negocio, no de un producto. */
	product_id: string | null;
	product_name: string | null;
	reasons: string;
	reports: number;
	created_at: string;
}

export const listContentReports = (offset = 0) =>
	call<ContentReport[]>("app_admin_content_reports", { p_limit: PAGE_SIZE, p_offset: offset });

export const resolveContentReport = (businessId: string, productId: string | null) =>
	call<void>("app_admin_resolve_content_report", { p_business: businessId, p_product: productId });

export interface CatalogEntry {
	id: string;
	name: string;
	description?: string | null;
	price?: number;
	/** Variantes y lo que pide adjuntar. */
	details?: string | null;
	images?: string[];
	available: boolean;
	hidden: boolean;
	/** Palabra de la lista que aparece en sus textos. */
	banned: string | null;
}

export interface BusinessCatalog {
	business: { name: string; description: string | null; logo_url: string | null; cover_url: string | null; banned: string | null };
	products: CatalogEntry[];
	sections: CatalogEntry[];
	groups: CatalogEntry[];
	options: CatalogEntry[];
	suggestions: CatalogEntry[];
	history: { action: string; detail: { name?: string; message?: string; reason?: string | null }; created_at: string }[];
}

export const getBusinessCatalog = (businessId: string) =>
	call<BusinessCatalog>("app_admin_business_catalog", { p_business: businessId });

export type ModerationKind = "product" | "section" | "group" | "option" | "suggestion" | "business";
export type ModerationAction = "hide" | "show" | "remove" | "remove_images" | "remove_logo" | "remove_cover" | "remove_description";

/** Aplica la medida (se avisa al dueño) y borra del almacenamiento las fotos que ya nadie usa. */
export async function moderate(input: {
	business: string;
	kind: ModerationKind;
	id: string | null;
	action: ModerationAction;
	reason?: string;
}) {
	const result = await call<{ kept: boolean; files: string[] }>("app_admin_moderate", {
		p_business: input.business,
		p_kind: input.kind,
		p_id: input.id,
		p_action: input.action,
		p_reason: input.reason ?? null,
	});
	const paths = result.files
		.map((url) => url.split("/object/public/coco-media/")[1]?.split("?")[0])
		.filter((p): p is string => !!p)
		.map(decodeURIComponent);
	// La medida ya quedó aplicada: si el borrado falla, solo se avisa.
	const failed = paths.length > 0 && !!(await supabase.storage.from("coco-media").remove(paths)).error;
	return { kept: result.kept, filesLeft: failed };
}

export const listBannedWords = () => call<string[]>("app_admin_banned_words");

export const setBannedWord = (word: string, on: boolean) =>
	call<void>("app_admin_set_banned_word", { p_word: word, p_on: on });

export const listCashReports = (status: CashReport["status"] | null, offset = 0) =>
	call<CashReport[]>("app_admin_cash_reports", {
		p_status: status,
		p_limit: PAGE_SIZE,
		p_offset: offset,
	});

export interface CardRefund {
	payment_id: string;
	order_id: string;
	business_name: string | null;
	client_name: string | null;
	client_phone: string | null;
	amount: number;
	status: "refund_failed" | "refund_pending" | "refunded";
	error: string | null;
	created_at: string;
	updated_at: string;
}

/** Devoluciones a tarjeta sin terminar; con `all`, también las ya hechas. */
export const listCardRefunds = (all: boolean, offset = 0) =>
	call<CardRefund[]>("app_admin_card_refunds", { p_all: all, p_limit: PAGE_SIZE, p_offset: offset });

export const retryCardRefund = (paymentId: string) => call<void>("app_admin_retry_refund", { p_payment_id: paymentId });

export interface CardPayment {
	payment_id: string;
	order_id: string;
	business_name: string | null;
	client_name: string | null;
	order_status: string;
	status: "approved" | "refund_pending" | "refunded" | "refund_failed";
	amount: number;
	mp_fee: number;
	/** Nulos hasta que el pedido se entrega. */
	business_credit: number | null;
	driver_credit: number | null;
	platform_fee: number;
	created_at: string;
}

export const listCardPayments = (offset = 0, search = "") =>
	// Sin búsqueda no se manda el parámetro: así sigue sirviendo con la base sin la migración 22500.
	call<CardPayment[]>("app_admin_card_payments", { p_limit: PAGE_SIZE, p_offset: offset, p_search: search || undefined });

/** settled = el efectivo sí se entregó (cierra la rendición); false = no procede y la rendición se reabre. */
export const resolveCashReport = (a: { id: string; settled: boolean; note: string }) =>
	call<void>("app_admin_resolve_cash_report", {
		p_id: a.id,
		p_settled: a.settled,
		p_note: a.note.trim(),
	});

export const resolveClientReport = (a: { id: string; upheld: boolean; note: string; action: "warning" | "suspend" | null }) =>
	call<void>("app_admin_resolve_client_report", {
		p_id: a.id,
		p_upheld: a.upheld,
		p_note: a.note.trim(),
		p_action: a.action,
	});

export const listOrders = (a: { status?: string | null; search?: string; offset?: number }) =>
	call<AdminOrder[]>("app_admin_orders", {
		p_status: a.status ?? null,
		p_search: a.search?.trim() || null,
		p_limit: PAGE_SIZE,
		p_offset: a.offset ?? 0,
	});

export const getRevenue = (from: string, to: string) =>
	call<Revenue>("app_admin_revenue", { p_from: from, p_to: to });

export const listSettings = () => call<PlatformSetting[]>("app_admin_settings");

export const listAudit = (offset = 0, search = "", actions?: string[]) =>
	call<AuditEntry[]>("app_admin_audit", {
		p_limit: PAGE_SIZE,
		p_offset: offset,
		p_search: search || undefined,
		p_actions: search ? actions : undefined,
	});

// Los catálogos los puede leer cualquier usuario autenticado (RLS), incluidos los ocultos.
export async function listCatalogs() {
	const [groups, categories, vehicles, errands, reasons] = await Promise.all([
		supabase.from("business_category_groups").select("*").order("position"),
		supabase.from("business_categories").select("*").order("position"),
		supabase.from("vehicle_types").select("*").order("rank"),
		supabase.from("errand_types").select("*").order("position"),
		supabase.from("errand_cancel_reasons").select("*").order("position"),
	]);
	const failed = groups.error ?? categories.error ?? vehicles.error ?? errands.error ?? reasons.error;
	if (failed) throw new Error(failed.message);
	return {
		groups: (groups.data ?? []) as CategoryGroup[],
		categories: (categories.data ?? []) as Category[],
		vehicles: (vehicles.data ?? []) as VehicleType[],
		errands: (errands.data ?? []) as ErrandTypeRow[],
		reasons: (reasons.data ?? []) as CancelReason[],
	};
}

// ---------------------------------------------------------------- acciones

export const setBusinessStatus = (id: string, status: BusinessStatus) =>
	call<void>("app_admin_set_business_status", { p_id: id, p_status: status });

/** Sin `allowed` solo consulta si el negocio puede vender alcohol. */
export const businessAlcohol = (id: string, allowed?: boolean) =>
	call<boolean>("app_admin_alcohol", { p_business: id, ...(allowed === undefined ? {} : { p_allowed: allowed }) });

export const reinstateBusiness = (id: string) =>
	call<void>("app_admin_reinstate_business", { p_id: id });

export const registerBusinessPayment = (id: string, amount: number) =>
	call<void>("app_admin_register_payment", { p_id: id, p_amount: amount });

/** Sin `role` suspende o reactiva toda la cuenta (ninguna app); con `role`, solo ese rol. */
export const setUserStatus = (id: string, status: UserStatus, role?: Exclude<UserRole, "admin">) =>
	call<void>("app_admin_set_user_status", { p_id: id, p_status: status, p_role: role ?? null });

export interface AccountRole {
	role: Exclude<UserRole, "admin">;
	status: UserStatus;
	/** Solo para el rol de repartidor. */
	approval: "pending" | "approved" | "rejected" | null;
}

export const getUserRoles = (id: string) => call<AccountRole[]>("app_admin_user_roles", { p_id: id });

export const resolveReport = (a: {
	id: string;
	upheld: boolean;
	note: string;
	sanction: number;
	suspend: boolean;
}) =>
	call<void>("app_admin_resolve_report", {
		p_id: a.id,
		p_upheld: a.upheld,
		p_note: a.note.trim(),
		p_sanction: a.sanction,
		p_suspend: a.suspend,
	});

export const setSetting = (key: string, value: number) =>
	call<void>("app_admin_set_setting", { p_key: key, p_value: value });

export interface ZoneWarning {
	zone_key: string;
	/** null = usa la distancia general. */
	warn_km: number | null;
}

export const listZoneWarnings = () => call<ZoneWarning[]>("app_admin_zone_warnings");

export const setZoneWarning = (key: string, km: number | null) =>
	call<void>("app_admin_set_zone_warn", { p_key: key, p_km: km });

/**
 * Pareja de zonas (claves "Estado|Municipio" o "Estado|Municipio|Localidad", a <= b; a = b es la misma zona): su envío
 * (monto fijo, o % del pedido con mínimo y máximo), el tiempo de entrega esperado y la gracia para poder reportar al
 * repartidor. fee_kind null = sin tarifa.
 */
export interface MunicipalityFee {
	municipality_a: string;
	municipality_b: string;
	fee_kind: "fixed" | "percent" | null;
	fee_value: number | null;
	fee_min: number | null;
	fee_max: number | null;
	delivery_minutes: number | null;
	grace_percent: number | null;
	updated_at: string | null;
	/** Algún negocio está en una zona de la pareja y atiende la otra (o la misma). */
	needed: boolean;
}

/** Mismo tope que valida la base (migración 11000). */
export const MUNICIPALITY_FEE_MAX = 99000;

export const listMunicipalityFees = () => call<MunicipalityFee[]>("app_admin_municipality_fees");

export interface MunicipalityFeeInput {
	kind: "fixed" | "percent";
	value: number;
	min: number;
	max: number;
	minutes: number;
	grace: number;
}

/** input null quita la tarifa de la pareja. */
export const setMunicipalityFee = (a: string, b: string, input: MunicipalityFeeInput | null) =>
	call<void>("app_admin_set_municipality_fee", {
		p_a: a,
		p_b: b,
		p_kind: input?.kind ?? null,
		p_value: input?.value ?? null,
		p_min: input?.min ?? 0,
		p_max: input?.max ?? MUNICIPALITY_FEE_MAX,
		p_minutes: input?.minutes ?? 45,
		p_grace: input?.grace ?? 25,
	});

export const saveGroup = (g: CategoryGroup) =>
	call<void>("app_admin_save_group", {
		p_id: g.id,
		p_title: g.title,
		p_position: g.position,
		p_active: g.active,
	});

export const saveCategory = (c: Category) =>
	call<void>("app_admin_save_category", {
		p_id: c.id,
		p_label: c.label,
		p_group_id: c.group_id,
		p_position: c.position,
		p_active: c.active,
		p_modes: c.default_fulfillment_modes,
		p_places: c.default_service_places,
	});

export const saveVehicle = (v: VehicleType) =>
	call<void>("app_admin_save_vehicle", {
		p_id: v.id,
		p_label: v.label,
		p_description: v.description,
		p_icon: v.icon,
		p_rank: v.rank,
		p_requires_plate: v.requires_plate,
		p_allows_freight: v.allows_freight,
		p_active: v.active,
	});

export type LedgerKind = "platform_fee" | "free_shipping_credit" | "payment" | "charge" | "adjustment" | "payout" | "card_sale";

export interface LedgerEntry {
	id: string;
	order_id: string | null;
	kind: LedgerKind;
	amount: number;
	balance_after: number;
	note: string | null;
	created_at: string;
}

export const listLedger = (businessId: string, offset = 0) =>
	call<LedgerEntry[]>("app_admin_ledger", { p_business: businessId, p_limit: PAGE_SIZE, p_offset: offset });

export const setFreeShippingSponsor = (businessId: string, sponsor: "business" | "coco") =>
	call<void>("app_admin_set_free_shipping_sponsor", { p_business: businessId, p_sponsor: sponsor });

export const adjustBalance = (businessId: string, amount: number, note: string) =>
	call<void>("app_admin_adjust_balance", { p_business: businessId, p_amount: amount, p_note: note.trim() });

// ---------------------------------------------------------------- equipo (trabajadores)

export interface StaffMemberAdmin {
	id: string;
	user_id: string;
	name: string | null;
	email: string | null;
	phone: string | null;
	status: "pending" | "active" | "suspended";
	permissions: Record<string, boolean>;
	created_at: string;
}

export interface BusinessStaffAdmin {
	max_staff: number;
	staff: StaffMemberAdmin[];
}

export const getBusinessStaff = (business: string) =>
	call<BusinessStaffAdmin>("app_admin_business_staff", { p_business: business });

export const setStaffLimit = (business: string, limit: number) =>
	call<void>("app_admin_set_staff_limit", { p_business: business, p_limit: limit });

export const setStaffStatus = (link: string, suspend: boolean, note?: string) =>
	call<void>("app_admin_set_staff_status", { p_link: link, p_suspend: suspend, p_note: note ?? null });

/** Aviso (push) al dueño del negocio; `link` indica de qué trabajador trata (queda en la auditoría). */
export const warnBusiness = (business: string, message: string, link?: string) =>
	call<void>("app_admin_warn_business", { p_business: business, p_message: message, p_link: link ?? null });

export interface DriverRequest {
	user_id: string;
	name: string | null;
	email: string | null;
	phone: string | null;
	approval: "pending" | "rejected";
	reject_reason: string | null;
	/** Tipos de vehículo registrados, separados por coma. */
	vehicles: string | null;
	created_at: string | null;
}

/** Solicitudes de repartidor: por revisar primero y luego las rechazadas. */
export const listDriverRequests = (offset = 0) =>
	call<DriverRequest[]>("app_admin_driver_requests", { p_limit: PAGE_SIZE, p_offset: offset });

export const reviewDriver = (userId: string, approve: boolean, reason?: string) =>
	call<void>("app_admin_review_driver", { p_user: userId, p_approve: approve, p_reason: reason ?? null });

export interface AdminAccessRequest {
	user_id: string;
	name: string | null;
	email: string | null;
	avatar_url: string | null;
	status: "pending" | "rejected";
	reject_reason: string | null;
	created_at: string | null;
}

/** Cuentas de Google que pidieron entrar a la app de administración. */
export const listAdminAccessRequests = (offset = 0) =>
	call<AdminAccessRequest[]>("app_admin_access_requests", { p_limit: PAGE_SIZE, p_offset: offset });

export const reviewAdminAccess = (userId: string, approve: boolean, reason?: string) =>
	call<void>("app_admin_review_access", { p_user: userId, p_approve: approve, p_reason: reason ?? null });

export type PushAudience = "all" | "roles" | "users";

/** Aviso push del administrador. Devuelve cuántos usuarios con dispositivo registrado lo recibirán. */
export const sendPush = (a: { audience: PushAudience; roles?: string[]; userIds?: string[]; title: string; body: string }) =>
	call<number>("app_admin_send_push", {
		p_audience: a.audience,
		p_roles: a.audience === "roles" ? a.roles ?? [] : null,
		p_users: a.audience === "users" ? a.userIds ?? [] : null,
		p_title: a.title,
		p_body: a.body,
	});

/** Todas las cuentas (para elegir destinatarios), pidiendo páginas hasta agotarlas. */
export const listAllUsers = async () => {
	const all: AdminUser[] = [];
	const limit = 100; // el máximo que entrega app_admin_users
	for (let offset = 0; ; offset += limit) {
		const page = await listUsers({ offset, limit });
		all.push(...page);
		if (page.length < limit) return all;
	}
};

// ---------------------------------------------------------------- apertura y promociones

export type PromotionAudience = "business" | "driver" | "all";

export interface Promotion {
	id: string;
	audience: PromotionAudience;
	business_id: string | null;
	driver_id: string | null;
	target_name: string | null;
	percent: number;
	starts_at: string;
	ends_at: string;
	note: string | null;
	/** Filtro con el que se armó la lista; null si es para todos o para uno. */
	filter_label: string | null;
	targets: number;
}

export type PromotionFilter = "all" | "top_rated" | "most_active" | "new" | "inactive";

/** Fecha de apertura "AAAA-MM-DD"; sin fecha (o en pausa) se cobra todo. */
export const getLaunchDate = () => call<string | null>("app_admin_launch_date");

export const setLaunchDate = (date: string | null) => call<void>("app_admin_set_launch_date", { p_date: date });

/** Última fecha de aprobación que da derecho a los meses gratis; null = indefinido. */
export const getWelcomeUntil = () => call<string | null>("app_admin_welcome_until");

export const setWelcomeUntil = (date: string | null) => call<void>("app_admin_set_welcome_until", { p_date: date });

export const getLaunchPaused = () => call<boolean>("app_admin_launch_paused");

export const setLaunchPaused = (paused: boolean) => call<void>("app_admin_set_launch_paused", { p_paused: paused });

export const countPromoTargets = (audience: PromotionAudience, filter: PromotionFilter, value: number) =>
	call<number>("app_admin_promo_count", { p_audience: audience, p_filter: filter, p_value: value });

export const listPromotions = () => call<Promotion[]>("app_admin_promotions");

export const createPromotion = (a: {
	audience: PromotionAudience;
	percent: number;
	/** "AAAA-MM-DD", ambas inclusive. */
	starts: string;
	ends: string;
	note: string;
	businessId?: string;
	driverId?: string;
	filter?: PromotionFilter;
	value?: number;
}) =>
	call<string>("app_admin_create_promotion", {
		p_filter: a.filter ?? "all",
		p_value: a.value ?? null,
		p_audience: a.audience,
		p_percent: a.percent,
		p_starts: a.starts,
		p_ends: a.ends,
		p_business_id: a.businessId ?? null,
		p_driver_id: a.driverId ?? null,
		p_note: a.note.trim() || null,
	});

export const endPromotion = (id: string) => call<void>("app_admin_end_promotion", { p_id: id });

// ---------------------------------------------------------------- mis avisos

export type AdminNotice = "admin_approval" | "admin_receipt" | "admin_report" | "admin_access" | "admin_zone_fee";

/** Solo trae los que se han tocado; el que falta está encendido. */
export const getNoticePrefs = () => call<Partial<Record<AdminNotice, boolean>>>("app_admin_notice_prefs");

export const setNotice = (type: AdminNotice, on: boolean) => call<void>("app_admin_set_notice", { p_type: type, p_on: on });

// ---------------------------------------------------------------- cobranza

export interface PaymentReceipt {
	id: string;
	name: string;
	is_driver: boolean;
	amount: number;
	balance: number;
	image_path: string;
	created_at: string;
}

export interface CocoBank {
	name: string | null;
	holder: string | null;
	clabe: string | null;
}

export const listPaymentReceipts = () => call<PaymentReceipt[]>("app_admin_payment_receipts");

export const reviewReceipt = (id: string, approve: boolean, note = "") =>
	call<void>("app_admin_review_receipt", { p_id: id, p_approve: approve, p_note: note.trim() || null });

export const getCocoBank = () => call<CocoBank>("app_admin_bank");

export const setCocoBank = (bank: { name: string; holder: string; clabe: string }) =>
	call<void>("app_admin_set_bank", { p_name: bank.name, p_holder: bank.holder, p_clabe: bank.clabe });

export interface Payout {
	id: string;
	is_driver: boolean;
	name: string;
	amount: number;
	bank_name: string | null;
	account_holder: string | null;
	clabe: string | null;
}

export const listPayouts = () => call<Payout[]>("app_admin_payouts");

export const registerPayout = ({ id, is_driver }: Payout, amount: number, reference: string) =>
	call<void>("app_admin_register_payout", {
		p_id: id,
		p_is_driver: is_driver,
		p_amount: amount,
		p_reference: reference.trim(),
	});

export interface FeeAlert {
	order_id: string;
	name: string;
	kind: "received_cancelled" | "auto_closed";
	total: number;
	happened_at: string;
}

export const listFeeAlerts = () => call<FeeAlert[]>("app_admin_fee_alerts");

export interface DriverReport {
	id: string;
	kind: "load" | "wait" | "errand" | "order";
	order_id: string;
	driver_name: string;
	client_name: string | null;
	note: string;
	photo: string | null;
	happened_at: string;
}

export const listDriverReports = () => call<DriverReport[]>("app_admin_driver_reports");

/** Libera el PIN del mandado de un reporte «PIN: …» y lo cierra: el repartidor entrega sin código. */
export const releasePin = (reportId: string) => call<void>("app_admin_release_pin", { p_report: reportId });
export const resolveErrandReport = (id: string, cancel: boolean) =>
	call<void>("app_admin_resolve_errand_report", { p_id: id, p_cancel: cancel });

export interface ErrandTypeRow {
	id: string;
	label: string;
	description: string;
	icon: string;
	route: string;
	allows_wait: boolean;
	max_stops: number;
	min_fee: number;
	extra_stop_fee: number;
	max_minutes: number;
	position: number;
	active: boolean;
}

export interface CancelReason {
	code: string;
	label: string;
	rule: string;
	position: number;
	active: boolean;
}

export const saveErrandType = (t: ErrandTypeRow) =>
	call<void>("app_admin_save_errand_type", {
		p_id: t.id,
		p_label: t.label,
		p_description: t.description,
		p_icon: t.icon,
		p_route: t.route,
		p_allows_wait: t.allows_wait,
		p_max_stops: t.max_stops,
		p_min_fee: t.min_fee,
		p_extra_stop_fee: t.extra_stop_fee,
		p_max_minutes: t.max_minutes,
		p_position: t.position,
		p_active: t.active,
	});

export const saveCancelReason = (r: CancelReason) =>
	call<void>("app_admin_save_cancel_reason", {
		p_code: r.code,
		p_label: r.label,
		p_rule: r.rule,
		p_position: r.position,
		p_active: r.active,
	});

export const transferBusiness = (businessId: string, email: string) =>
	call<number>("app_admin_transfer_business", { p_business: businessId, p_email: email });

export const reviewLoadReport = (id: string, uphold: boolean) =>
	call<void>("app_admin_review_load", { p_id: id, p_uphold: uphold });

// ---------------------------------------------------------------- control de visitas (prospectos)
// Tabla propia sin lógica de negocio: la protege RLS (solo administrador, migración 22600).

export type ProspectStatus = "pending" | "visited" | "accepted" | "declined";

export interface Prospect {
	id: string;
	name: string;
	category_id: string;
	location: { lat: number; lng: number };
	status: ProspectStatus;
	contact_name: string | null;
	phone: string | null;
	return_on: string | null;
	note: string | null;
	visited_at: string | null;
}

export type ProspectInput = Omit<Prospect, "id" | "visited_at">;

const fail = (error: { message: string } | null) => {
	if (error) throw new Error(error.message);
};

/** Los lugares y los giros para nombrarlos. */
export async function listProspects() {
	const [places, categories] = await Promise.all([
		// shortcut: la base entrega hasta 1000 filas; paginar cuando se acerque.
		supabase.from("prospects").select("*").order("created_at", { ascending: false }),
		supabase.from("business_categories").select("id, label, active").order("label"),
	]);
	fail(places.error ?? categories.error);
	return {
		places: (places.data ?? []) as Prospect[],
		categories: (categories.data ?? []) as { id: string; label: string; active: boolean }[],
	};
}

export async function saveProspect(id: string | undefined, input: ProspectInput) {
	const table = supabase.from("prospects");
	const { error } = await (id ? table.update(input).eq("id", id) : table.insert(input));
	fail(error);
}

export async function deleteProspect(id: string) {
	const { error } = await supabase.from("prospects").delete().eq("id", id);
	fail(error);
}

// ---------------------------------------------------------------- anuncios

export interface AdToReview {
	id: string;
	businessId: string;
	businessName: string;
	title: string;
	body: string;
	cta: string;
	imageUrl: string;
	startsOn: string;
	weeks: number;
	offerUntil: string;
	total: number;
	zones: string[];
}

export const listAdBanners = () => call<AdToReview[]>("app_admin_ad_banners");

/** «expired» = ya había empezado su semana: se le regresa el saldo. */
export const reviewAdBanner = (id: string, approve: boolean, reason?: string) =>
	call<"approved" | "rejected" | "expired">("app_admin_review_ad", { p_id: id, p_approve: approve, p_reason: reason ?? null });
