import {
	StyleSheet,
} from "react-native";
import { Text } from "@coco/shared/components/Typography";
import { FontSize, FontWeight } from "@coco/shared/config/theme";
import { PRODUCT_TAGS, type Product } from "@coco/shared/core/entities";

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
});
