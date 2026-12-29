import { Platform } from "react-native";

/** Paquete de saldo de la «offering» de RevenueCat. */
export interface AdPack {
	id: string;
	amount: number;
	/** Precio de la tienda, ya con moneda. */
	price: string;
	/** «pending» = la tienda aún no cobra (pago en efectivo o por autorizar): se abona cuando cobre. */
	buy: () => Promise<"bought" | "cancelled" | "pending">;
}

const KEY = Platform.OS === "ios" ? process.env.EXPO_PUBLIC_REVENUECAT_IOS_KEY : process.env.EXPO_PUBLIC_REVENUECAT_ANDROID_KEY;
const OFFERING = "saldo";
// El monto va en el nombre del producto: el webhook lo lee igual.
const PACK = /^saldo_(\d{1,5})(?::|$)/;

export const storeAvailable = true;

/** Vacío mientras no haya llave de RevenueCat o paquetes en la «offering». */
export const getAdPacks = async (businessId: string): Promise<AdPack[]> => {
	if (!KEY) return [];
	// Se carga aquí: sin llave no hace falta tocar el módulo nativo.
	const { default: Purchases, LOG_LEVEL } = await import("react-native-purchases");
	// El usuario de RevenueCat es el negocio (no la persona): a él se le abona.
	if (await Purchases.isConfigured()) await Purchases.logIn(businessId);
	else {
		if (__DEV__) await Purchases.setLogLevel(LOG_LEVEL.DEBUG);
		Purchases.configure({ apiKey: KEY, appUserID: businessId });
	}
	// Con «offerings» la compra también se puede simular en Expo Go (llave de Test Store).
	const { all, current } = await Purchases.getOfferings();
	const packages = (all[OFFERING] ?? current)?.availablePackages ?? [];
	return packages
		.flatMap((pack) => {
			const amount = PACK.exec(pack.product.identifier)?.[1];
			if (!amount) return [];
			const buy: AdPack["buy"] = async () => {
				try {
					await Purchases.purchasePackage(pack);
					return "bought";
				} catch (error: any) {
					if (error?.userCancelled) return "cancelled";
					if (error?.code === Purchases.PURCHASES_ERROR_CODE.PAYMENT_PENDING_ERROR) return "pending";
					throw error;
				}
			};
			return [{ id: pack.identifier, amount: Number(amount), price: pack.product.priceString, buy }];
		})
		.sort((a, b) => a.amount - b.amount);
};
