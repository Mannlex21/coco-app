export const TABLES = {
	BUSINESSES: "businesses",
	SECTIONS: "sections",
	PRODUCTS: "products",
	MODIFIER_GROUPS: "modifier_groups",
	MODIFIER_OPTIONS: "modifier_options",
	MODIFIER_GROUP_OPTIONS: "modifier_group_options",
	PRODUCT_CROSS_SELL_GROUPS: "product_cross_sell_groups",
	PRODUCT_CROSS_SELL_ITEMS: "product_cross_sell_items",
	BUSINESS_HOURS: "business_hours",
	ORDERS: "orders",
	ORDER_ITEMS: "order_items",
	BUSINESS_DRIVERS: "business_drivers",
	BUSINESS_STAFF: "business_staff",
	BUSINESS_ACTIVITY: "business_activity",
	USER_ADDRESSES: "user_addresses",
} as const;

// Esto te permite extraer el tipo si llegas a necesitarlo en alguna función
export type TableName = (typeof TABLES)[keyof typeof TABLES];
