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
import { useAppStore } from "@coco/shared/hooks/useAppStore";
import { useTheme } from "@coco/shared/hooks/useTheme";
import { formatMoney } from "@/utils/orderUi";
import { countOf } from "@coco/shared/utils/plural";

interface Props {
	/** bar: barra ancha al pie de una pantalla. floating: píldora centrada que flota sobre la barra de pestañas. */
	variant?: "bar" | "floating";
	/** Solo floating: separación entre la píldora y la barra de pestañas. */
	gap?: number;
}

// Alto de la FloatingTabBar: 8 (padding superior) + 60 (píldora) + su padding inferior (inset seguro, mínimo 8).
const TAB_BAR_CONTENT_HEIGHT = 68;

/** Acceso al carrito con el número de artículos y el total; solo aparece con artículos. */
export const CartBar = ({ variant = "bar", gap = 8 }: Props) => {
	const { colors } = useTheme();
	const navigation = useNavigation<any>();
	const insets = useSafeAreaInsets();
	const count = useAppStore((s) => s.cart.reduce((n, i) => n + i.quantity, 0));
	const total = useAppStore((s) => s.cartTotal());
	if (count === 0) return null;

	const content = (
		<TouchableOpacity
			style={[variant === "floating" ? styles.pill : styles.bar, { backgroundColor: colors.clientBg }]}
			onPress={() => navigation.navigate("Cart")}
			activeOpacity={0.85}
			accessibilityLabel={`Ver carrito, ${countOf(count, "artículo")}, ${formatMoney(total)}`}
		>
			{variant === "bar" && <Ionicons name="cart" size={22} color={colors.textOnPrimary} />}
			<Text style={[styles.label, variant === "bar" && { flex: 1 }, { color: colors.textOnPrimary }]}>Ver carrito</Text>
			{variant === "bar" ? (
				<Text style={[styles.label, { color: colors.textOnPrimary }]}>{count} · {formatMoney(total)}</Text>
			) : (
				<View style={[styles.count, { backgroundColor: colors.textOnPrimary }]}>
					<Text style={[styles.countText, { color: colors.clientBg }]}>{count > 99 ? "99+" : count}</Text>
				</View>
			)}
		</TouchableOpacity>
	);

	if (variant === "floating") {
		return (
			<View style={[styles.floatingWrap, { bottom: TAB_BAR_CONTENT_HEIGHT + Math.max(insets.bottom, 8) + gap }]} pointerEvents="box-none">
				{content}
			</View>
		);
	}
	return <View style={[styles.wrap, { paddingBottom: insets.bottom + Spacing.sm }]}>{content}</View>;
};

const styles = StyleSheet.create({
	wrap: { paddingHorizontal: Spacing.lg, paddingTop: Spacing.sm },
	floatingWrap: { position: "absolute", left: 0, right: 0, alignItems: "center" },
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
