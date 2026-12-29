import type { AdPack } from "./adPurchases";

// La web no tiene tienda: el saldo se consulta aquí y se compra en el celular o la tablet.
export const storeAvailable = false;

export const getAdPacks = async (_businessId: string): Promise<AdPack[]> => [];
