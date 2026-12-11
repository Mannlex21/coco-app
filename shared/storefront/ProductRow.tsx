import { Image, StyleSheet, TouchableOpacity, View } from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { Text } from "@coco/shared/components/Typography";
import { BorderRadius, FontSize, FontWeight, Spacing } from "@coco/shared/config/theme";
import { PRODUCT_TAGS } from "@coco/shared/core/entities/Product";
import { useTheme } from "@coco/shared/hooks/useTheme";
import { formatMoney } from "./format";
import type { CatalogProduct } from "./useBusinessCatalog";

interface Props {
	product: CatalogProduct;
	/** Motivo por el que no se puede pedir (pausado, agotado…); null si sí. */
	blocked: string | null;
	quantity?: number;
	onOpen: () => void;
	/** Sin `onAdd` la fila no lleva control de carrito (vista previa del negocio). */
	onAdd?: () => void;
	onStepUp?: () => void;
	onStepDown?: () => void;
}

/** Producto de una sección en lista: texto a la izquierda, imagen y botón «+» a la derecha. */
export const ProductRow = ({ product: item, blocked, quantity = 0, onOpen, onAdd, onStepUp, onStepDown }: Props) => {
	const { colors } = useTheme();
	const meta = [
		item.kind === "service" && item.durationMinutes ? `${item.durationMinutes} min` : null,
		item.priceType === "estimated" ? "Precio aproximado" : null,
		item.calories ? `${item.calories} kcal` : null,
		...item.tags.map((t) => PRODUCT_TAGS.find((x) => x.value === t)?.label),
	]
		.filter(Boolean)
		.join(" · ");

	return (
		<TouchableOpacity
			style={[styles.row, { borderColor: colors.borderLight, opacity: blocked ? 0.55 : 1 }]}
			onPress={onOpen}
			activeOpacity={0.7}
		>
			<View style={{ flex: 1, gap: 2 }}>
				<Text style={[styles.pname, { color: colors.textPrimaryLight }]} numberOfLines={2}>
					{item.name}
				</Text>
				<View style={styles.priceRow}>
					<Text style={[styles.price, { color: colors.textPrimaryLight }]}>
						{item.priceType === "estimated" ? "Desde " : ""}
						{formatMoney(item.price)}
					</Text>
					{item.compareAtPrice != null && item.compareAtPrice > item.price && (
						<Text style={{ color: colors.textSecondaryLight, textDecorationLine: "line-through", fontSize: FontSize.sm }}>
							{formatMoney(item.compareAtPrice)}
						</Text>
					)}
				</View>
				{!!item.description && (
					<Text style={{ color: colors.textSecondaryLight, fontSize: FontSize.sm }} numberOfLines={2}>
						{item.description}
					</Text>
				)}
				{!!meta && <Text style={{ color: colors.textSecondaryLight, fontSize: FontSize.xs }}>{meta}</Text>}
				{blocked && (
					<Text style={{ color: colors.error, fontSize: FontSize.xs, fontWeight: FontWeight.semibold }}>{blocked}</Text>
				)}
			</View>
			{/* Con imagen: bloque de ancho fijo estirado al alto de la fila; sin imagen: solo el botón, centrado. */}
			<View style={item.imageUrl ? styles.mediaImage : styles.mediaPlain}>
				{!!item.imageUrl && <Image source={{ uri: item.imageUrl }} style={styles.thumb} />}
				{!blocked &&
					!!onAdd &&
					(quantity > 0 ? (
						<View style={[styles.stepper, item.imageUrl ? styles.plusOnImage : null, { backgroundColor: colors.clientBg }]}>
							<TouchableOpacity onPress={onStepDown} hitSlop={6} style={styles.stepBtn} accessibilityLabel={`Quitar uno de ${item.name}`}>
								<Ionicons name="remove" size={20} color={colors.textOnPrimary} />
							</TouchableOpacity>
							<Text style={[styles.stepQty, { color: colors.textOnPrimary }]}>{quantity}</Text>
							<TouchableOpacity onPress={onStepUp} hitSlop={6} style={styles.stepBtn} accessibilityLabel={`Agregar otro ${item.name}`}>
								<Ionicons name="add" size={20} color={colors.textOnPrimary} />
							</TouchableOpacity>
						</View>
					) : (
						<TouchableOpacity
							onPress={onAdd}
							style={[
								styles.plus,
								item.imageUrl ? styles.plusOnImage : null,
								{ backgroundColor: colors.surfaceLight, borderColor: colors.borderLight },
							]}
							hitSlop={8}
							accessibilityLabel={`Agregar ${item.name}`}
						>
							<Ionicons name="add" size={22} color={colors.textPrimaryLight} />
						</TouchableOpacity>
					))}
			</View>
		</TouchableOpacity>
	);
};

const styles = StyleSheet.create({
	row: {
		flexDirection: "row",
		gap: Spacing.md,
		marginHorizontal: Spacing.lg,
		paddingVertical: Spacing.md,
		borderBottomWidth: StyleSheet.hairlineWidth,
	},
	pname: { fontSize: FontSize.md, fontWeight: FontWeight.bold },
	priceRow: { flexDirection: "row", gap: Spacing.sm, alignItems: "center" },
	price: { fontSize: FontSize.md, fontWeight: FontWeight.semibold },
	mediaImage: { width: 96, minHeight: 96 },
	mediaPlain: { justifyContent: "center" },
	thumb: { position: "absolute", top: 0, right: 0, bottom: 0, left: 0, borderRadius: BorderRadius.md },
	plus: { width: 34, height: 34, borderRadius: BorderRadius.md, borderWidth: 1, alignItems: "center", justifyContent: "center" },
	plusOnImage: { position: "absolute", right: -6, bottom: -6 },
	stepper: { flexDirection: "row", alignItems: "center", height: 34, borderRadius: BorderRadius.md },
	stepBtn: { width: 30, height: 34, alignItems: "center", justifyContent: "center" },
	stepQty: { minWidth: 18, textAlign: "center", fontWeight: FontWeight.bold },
});
