import { Platform } from "react-native";

/** Paquete de saldo tal como está creado en la tienda del dispositivo. */
export interface AdPack {
	id: string;
	amount: number;
	/** Precio de la tienda, ya con moneda. */
	price: string;
	/** false = el usuario canceló. */
	buy: () => Promise<boolean>;
}

const KEY = Platform.OS === "ios" ? process.env.EXPO_PUBLIC_REVENUECAT_IOS_KEY : process.env.EXPO_PUBLIC_REVENUECAT_ANDROID_KEY;
// Los mismos identificadores en App Store Connect y Play Console; el webhook lee el monto del nombre.
const PACKS = ["saldo_100", "saldo_200", "saldo_500"];

export const storeAvailable = true;

/** Vacío mientras no haya llave de RevenueCat o paquetes en la tienda. */
export const getAdPacks = async (businessId: string): Promise<AdPack[]> => {
	if (!KEY) return [];
	// Se carga aquí: es un módulo nativo y sin llave no debe tocarse (Expo Go).
	const { default: Purchases, PRODUCT_CATEGORY } = await import("react-native-purchases");
	// El usuario de RevenueCat es el negocio (no la persona): a él se le abona.
	if (await Purchases.isConfigured()) await Purchases.logIn(businessId);
	else Purchases.configure({ apiKey: KEY, appUserID: businessId });
	const products = await Purchases.getProducts(PACKS, PRODUCT_CATEGORY.NON_SUBSCRIPTION);
	return products
		.map((product) => ({
			id: product.identifier,
			amount: Number(product.identifier.split(":")[0].replace("saldo_", "")),
			price: product.priceString,
			buy: async () => {
				try {
					await Purchases.purchaseStoreProduct(product);
					return true;
				} catch (error: any) {
					if (error?.userCancelled) return false;
					throw error;
				}
			},
		}))
		.sort((a, b) => a.amount - b.amount);
};
