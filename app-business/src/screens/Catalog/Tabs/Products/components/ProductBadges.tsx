import {
	StyleSheet,
} from "react-native";
import { Text } from "@coco/shared/components/Typography";
import { View } from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { FontSize, FontWeight } from "@coco/shared/config/theme";
import { PRODUCT_TAGS, type Product } from "@coco/shared/core/entities";
import type { RolesApp } from "@coco/shared/constants";
import { isDraft } from "@coco/shared/hooks/supabase/useProduct";

// Opacidad de la fila de un producto que el negocio ve borrador o pausado.
export const DIMMED_OPACITY = 0.5;

// Estos componentes viven en app-business: todo rol que no sea cliente es vista de negocio. Solo el negocio distingue borradores y pausados; el cliente ve el catálogo tal cual.
export const isDimmed = (item: Product, role?: RolesApp) =>
	role !== "client" && (isDraft(item) || !item.isAvailable);

// "Borrador" (sin sección) y "Pausado" (no disponible) con icono. Al cliente se le
// sigue mostrando "• Agotado" cuando el producto no está disponible.
export const ProductStatus = ({
	item,
	colors,
	role,
	size = FontSize.sm,
}: {
	item: Product;
	colors: any;
	role?: RolesApp;
	size?: number;
}) => {
	if (role === "client") {
		return item.isAvailable ? null : (
			<Text
				style={{
					color: colors.error,
					fontSize: size,
					fontWeight: FontWeight.medium,
				}}
				numberOfLines={1}
			>
				• Agotado
			</Text>
		);
	}

	const badge = (icon: "document-outline" | "pause-circle-outline", label: string, color: string) => (
		<View style={styles.status}>
			<Ionicons name={icon} size={size + 2} color={color} />
			<Text
				style={{ color, fontSize: size, fontWeight: FontWeight.medium }}
				numberOfLines={1}
			>
				{label}
			</Text>
		</View>
	);

	return (
		<>
			{isDraft(item) && badge("document-outline", "Borrador", colors.textSecondaryLight)}
			{!item.isAvailable && badge("pause-circle-outline", "Pausado", colors.error)}
		</>
	);
};

// Precio anterior tachado, solo si hay oferta.
export const CompareAtPrice = ({
	item,
	colors,
	size = FontSize.sm,
}: {
	item: Product;
	colors: any;
	size?: number;
}) =>
	item.compareAtPrice ? (
		<Text
			style={[
				styles.compare,
				{ color: colors.textSecondaryLight, fontSize: size },
			]}
		>
			${item.compareAtPrice.toFixed(2)}
		</Text>
	) : null;

// "Más vendido · Picante · 650 kcal"
export const ProductTagsLine = ({
	item,
	colors,
	size = FontSize.xs,
}: {
	item: Product;
	colors: any;
	size?: number;
}) => {
	const parts: string[] = (item.tags ?? []).map(
		(t) => PRODUCT_TAGS.find((p) => p.value === t)?.label ?? t,
	);
	if (item.calories != null) parts.push(`${item.calories} kcal`);
	if (item.priceType === "estimated") parts.push("Precio aproximado");
	if (item.kind === "service" && item.durationMinutes)
		parts.push(`${item.durationMinutes} min`);
	return parts.length > 0 ? (
		<Text
			style={{
				color: colors.businessBg,
				fontSize: size,
				fontWeight: FontWeight.medium,
			}}
			numberOfLines={1}
		>
			{parts.join(" · ")}
		</Text>
	) : null;
};

const styles = StyleSheet.create({
	compare: { textDecorationLine: "line-through" },
	status: { flexDirection: "row", alignItems: "center", gap: 3 },
});
