import {
	StyleSheet,
	TouchableOpacity,
	View,
} from "react-native";
import { Text } from "@coco/shared/components/Typography";
import { Ionicons } from "@expo/vector-icons";
import { useNavigation } from "@react-navigation/native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { BorderRadius, FontSize, FontWeight, Spacing } from "@coco/shared/config/theme";
import { cartItemUnitPrice, useAppStore } from "@coco/shared/hooks/useAppStore";
import { useTheme } from "@coco/shared/hooks/useTheme";
import { formatMoney } from "@/utils/orderUi";
import { countOf } from "@coco/shared/utils/plural";
import { TAB_BAR_CONTENT_HEIGHT, useTabBarBottom } from "@coco/shared/components/FloatingTabBar";
import { SAVE_BUTTON_MAX_WIDTH } from "@coco/shared/components/FloatingSaveButton";

interface Props {
	/** bar: barra ancha al pie de una pantalla. floating: píldora centrada que flota sobre la barra de pestañas. */
	variant?: "bar" | "floating";
	/** Solo floating: separación entre la píldora y la barra de pestañas. */
	gap?: number;
}

type Kind = "product" | "service";

/**
 * Accesos al carrito de productos y a los servicios por agendar, con número y total; solo aparecen los que tienen
 * algo. Con los dos, van lado a lado.
 */
export const CartBar = ({ variant = "bar", gap = 8 }: Props) => {
	const insets = useSafeAreaInsets();
	const tabBarBottom = useTabBarBottom();
	const hasProducts = useAppStore((s) => s.cart.length > 0);
	const hasServices = useAppStore((s) => s.serviceCart.length > 0);
	if (!hasProducts && !hasServices) return null;
	const both = hasProducts && hasServices;

	const buttons = (
		<>
			{hasProducts && <Button kind="product" variant={variant} compact={both} />}
			{hasServices && <Button kind="service" variant={variant} compact={both} />}
		</>
	);

	if (variant === "floating") {
		return (
			<View style={[styles.floatingWrap, { bottom: TAB_BAR_CONTENT_HEIGHT + tabBarBottom + gap }]} pointerEvents="box-none">
				{buttons}
			</View>
		);
	}
	return <View style={[styles.wrap, { paddingBottom: insets.bottom + Spacing.sm }]}>{buttons}</View>;
};

const Button = ({ kind, variant, compact }: { kind: Kind; variant: "bar" | "floating"; compact: boolean }) => {
	const { colors } = useTheme();
	const navigation = useNavigation<any>();
	const list = useAppStore((s) => (kind === "service" ? s.serviceCart : s.cart));
	const count = list.reduce((n, i) => n + i.quantity, 0);
	const total = list.reduce((sum, i) => sum + cartItemUnitPrice(i) * i.quantity, 0);
	const label = kind === "service" ? "Agendar" : "Ver carrito";
	return (
		<TouchableOpacity
			style={[variant === "floating" ? styles.pill : [styles.bar, { flex: 1 }], { backgroundColor: colors.clientBg }]}
			onPress={() => navigation.navigate("Cart", { kind })}
			activeOpacity={0.85}
			accessibilityLabel={`${label}, ${countOf(count, "artículo")}, ${formatMoney(total)}`}
		>
			{variant === "bar" && !compact && <Ionicons name={kind === "service" ? "calendar" : "cart"} size={22} color={colors.textOnPrimary} />}
			<Text style={[styles.label, variant === "bar" && { flex: 1 }, { color: colors.textOnPrimary }]} numberOfLines={1}>
				{label}
			</Text>
			{variant === "bar" ? (
				<Text style={[styles.label, { color: colors.textOnPrimary }]}>{compact ? count : `${count} · ${formatMoney(total)}`}</Text>
			) : (
				<View style={[styles.count, { backgroundColor: colors.textOnPrimary }]}>
					<Text style={[styles.countText, { color: colors.clientBg }]}>{count > 99 ? "99+" : count}</Text>
				</View>
			)}
		</TouchableOpacity>
	);
};

const styles = StyleSheet.create({
	// En tablet los botones no se estiran de lado a lado.
	wrap: { flexDirection: "row", gap: Spacing.sm, paddingHorizontal: Spacing.lg, paddingTop: Spacing.sm, width: "100%", maxWidth: SAVE_BUTTON_MAX_WIDTH, alignSelf: "center" },
	floatingWrap: { position: "absolute", left: 0, right: 0, flexDirection: "row", justifyContent: "center", gap: Spacing.sm },
	bar: {
		flexDirection: "row",
		alignItems: "center",
		gap: Spacing.md,
		paddingVertical: Spacing.md,
		paddingHorizontal: Spacing.md,
		borderRadius: BorderRadius.lg,
	},
	pill: {
		flexDirection: "row",
		alignItems: "center",
		gap: Spacing.sm,
		paddingVertical: Spacing.sm,
		paddingHorizontal: Spacing.lg,
		borderRadius: BorderRadius.md,
	},
	count: {
		minWidth: 24,
		height: 24,
		borderRadius: 12,
				paddingHorizontal: 4,
		alignItems: "center",
		justifyContent: "center",
	},
	countText: { fontSize: 13, fontWeight: FontWeight.bold },
	label: { fontSize: FontSize.md, fontWeight: FontWeight.bold },
});
