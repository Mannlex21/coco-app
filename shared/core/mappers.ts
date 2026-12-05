import type { Tables } from "@coco/shared/core/database.types";
import type {
	Business,
	BusinessCategory,
	BusinessPlan,
	BusinessStatus,
	GeoLocation,
	Product,
	Section,
	User,
} from "@coco/shared/core/entities";
import type { UserStatus } from "@coco/shared/core/entities/User";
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
	location: (row.location as unknown as GeoLocation | null) ?? {
		lat: 0,
		lng: 0,
	},
	phone: row.phone,
	logoUrl: row.logoUrl ?? undefined,
	coverUrl: row.coverUrl ?? undefined,
	isOpen: row.isOpen ?? false,
	deliveryCost: row.deliveryCost ?? 0,
	ownDriverIds: row.ownDriverIds ?? [],
	plan: (row.plan as BusinessPlan | null) ?? "free",
	platformFee: row.platformFee ?? 0,
	weeklyDebt: row.weeklyDebt ?? 0,
	lastPaymentDate: toOptionalDate(row.lastPaymentDate),
	paymentDeadline: toOptionalDate(row.paymentDeadline),
	status: (row.status as BusinessStatus | null) ?? "pending_approval",
	rating: row.rating ?? undefined,
	totalOrders: row.totalOrders ?? undefined,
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
	createdAt: toDate(row.created_at),
	updatedAt: toDate(row.updated_at),
	products,
});

export const mapProduct = (
	row: Tables<"products">,
	sectionIds: string[] = [],
	modifierGroupIds: string[] = [],
): Product => ({
	id: row.id,
	businessId: row.business_id,
	name: row.name,
	description: row.description ?? "",
	price: row.price,
	imageUrl: row.image_url ?? undefined,
	isAvailable: row.is_available,
	position: row.position,
	createdAt: toDate(row.created_at),
	updatedAt: toDate(row.updated_at),
	sectionIds,
	modifierGroupIds,
});
