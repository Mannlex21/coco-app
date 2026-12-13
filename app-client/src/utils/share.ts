import { Share } from "react-native";
import { SUPABASE_URL } from "@env";

/**
 * Enlace que abre la app en esa pantalla y, si no está instalada, lleva a Google Play (lo resuelve la función
 * `open-link` de Supabase). Las rutas deben coincidir con `linking` en App.tsx.
 */
const shareLink = (path: string) => `${SUPABASE_URL}/functions/v1/open-link?to=${path}`;

export const shareBusiness = (business: { id: string; name: string }) =>
	Share.share({ message: `Mira ${business.name} en Coco 🥥\n${shareLink(`business/${business.id}`)}` }).catch(() => {});

export const shareProduct = (business: { id: string; name: string }, product: { id: string; name: string }) =>
	Share.share({
		message: `Mira ${product.name} de ${business.name} en Coco 🥥\n${shareLink(`product/${business.id}/${product.id}`)}`,
	}).catch(() => {});
