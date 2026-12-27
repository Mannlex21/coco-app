import {
	StyleSheet,
	TouchableOpacity,
	View,
	useWindowDimensions,
} from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { ROOMY_WIDTH, useIsWide } from "@coco/shared/hooks/useIsTablet";
import { FIT_LINE, Text } from "@coco/shared/components/Typography";
import { PrimaryButton } from "@coco/shared/components/PrimaryButton";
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
	/**
	 * bar: pie de una pantalla (cantidad y total arriba del botón). floating: píldora sobre la barra de pestañas.
	 * header: botón en el encabezado (tablet y computadora). panel: como `bar`, dentro de una tarjeta.
	 */
	variant?: Variant;
	/** Solo floating: separación entre la píldora y la barra de pestañas. */
	gap?: number;
}

type Kind = "product" | "service";
type Variant = "bar" | "floating" | "header" | "panel";

/**
 * Accesos al carrito de productos y a los servicios por agendar; solo aparecen los que tienen algo. Con los dos, van
 * lado a lado. Los montos y cantidades van fuera del botón, como en el resto de los pies de pantalla.
 */
export const CartBar = ({ variant = "bar", gap = 8 }: Props) => {
	const { colors } = useTheme();
	const insets = useSafeAreaInsets();
	const tabBarBottom = useTabBarBottom();
	const wide = useIsWide();
	const hasProducts = useAppStore((s) => s.cart.length > 0);
	const hasServices = useAppStore((s) => s.serviceCart.length > 0);
	// En pantalla ancha el carrito ya está en la barra de arriba.
	if ((!hasProducts && !hasServices) || (wide && variant === "floating")) return null;
	const buttons = (
		<>
			{hasProducts && <Button kind="product" variant={variant} />}
			{hasServices && <Button kind="service" variant={variant} />}
		</>
	);

	if (variant === "header") return <View style={styles.header}>{buttons}</View>;
	if (variant === "panel") return <View style={styles.panel}>{buttons}</View>;
	if (variant === "floating") {
		return (
			<View style={[styles.floatingWrap, { bottom: TAB_BAR_CONTENT_HEIGHT + tabBarBottom + gap }]} pointerEvents="box-none">
				{buttons}
			</View>
		);
	}
	return (
		<View style={[styles.footer, { borderColor: colors.borderLight, paddingBottom: insets.bottom + Spacing.sm }]}>
			<View style={styles.wrap}>{buttons}</View>
		</View>
	);
};

const Button = ({ kind, variant }: { kind: Kind; variant: Variant }) => {
	const { colors } = useTheme();
	const navigation = useNavigation<any>();
	// Solo en monitores cabe el texto junto al icono.
	const roomy = useWindowDimensions().width >= ROOMY_WIDTH;
	const list = useAppStore((s) => (kind === "service" ? s.serviceCart : s.cart));
	const count = list.reduce((n, i) => n + i.quantity, 0);
	const total = list.reduce((sum, i) => sum + cartItemUnitPrice(i) * i.quantity, 0);
	const label = kind === "service" ? "Agendar" : "Ver carrito";
	const open = () => navigation.navigate("Cart", { kind });
	if (variant === "bar" || variant === "panel") {
		return (
			<View style={styles.column}>
				<View style={styles.totalRow}>
					<Text style={{ color: colors.textSecondaryLight }}>{countOf(count, kind === "service" ? "servicio" : "artículo")}</Text>
					<Text {...FIT_LINE} style={[styles.label, styles.total, { color: colors.textPrimaryLight }]}>{formatMoney(total)}</Text>
				</View>
				<PrimaryButton title={label} onPress={open} />
			</View>
		);
	}
	if (variant === "header") {
		return (
			<TouchableOpacity
				style={[styles.headerButton, roomy && styles.headerButtonRoomy, { backgroundColor: colors.clientBg }]}
				onPress={open}
				activeOpacity={0.85}
				accessibilityRole="button"
				accessibilityLabel={`${label}, ${countOf(count, "artículo")}, ${formatMoney(total)}`}
			>
				<Ionicons name={kind === "service" ? "calendar-outline" : "cart-outline"} size={22} color={colors.textOnPrimary} />
				{roomy ? (
					<Text style={[styles.headerText, { color: colors.textOnPrimary }]}>
						{kind === "service" ? "Agendar" : "Carrito"} · {formatMoney(total)}
					</Text>
				) : (
					<View style={[styles.headerCount, { backgroundColor: colors.textOnPrimary, borderColor: colors.clientBg }]}>
						<Text style={[styles.countText, { color: colors.clientBg }]}>{count > 99 ? "99+" : count}</Text>
					</View>
				)}
			</TouchableOpacity>
		);
	}
	return (
		<TouchableOpacity
			style={[styles.pill, { backgroundColor: colors.clientBg }]}
			onPress={open}
			activeOpacity={0.85}
			accessibilityLabel={`${label}, ${countOf(count, "artículo")}, ${formatMoney(total)}`}
		>
			<Text style={[styles.label, { color: colors.textOnPrimary }]} numberOfLines={1}>
				{label}
			</Text>
			<View style={[styles.count, { backgroundColor: colors.textOnPrimary }]}>
				<Text style={[styles.countText, { color: colors.clientBg }]}>{count > 99 ? "99+" : count}</Text>
			</View>
		</TouchableOpacity>
	);
};

const styles = StyleSheet.create({
	header: { flexDirection: "row", gap: Spacing.sm },
	panel: { flexDirection: "row", gap: Spacing.sm },
	headerButton: { width: 44, height: 44, borderRadius: BorderRadius.md, flexDirection: "row", alignItems: "center", justifyContent: "center", gap: Spacing.sm },
	headerButtonRoomy: { width: "auto", paddingHorizontal: Spacing.md },
	headerText: { fontSize: FontSize.sm, fontWeight: FontWeight.bold },
	headerCount: { position: "absolute", top: -6, right: -6, minWidth: 22, height: 22, paddingHorizontal: 4, borderRadius: 11, borderWidth: 2, alignItems: "center", justifyContent: "center" },
	footer: { paddingHorizontal: Spacing.md, paddingTop: Spacing.sm, borderTopWidth: StyleSheet.hairlineWidth },
	// En tablet los botones no se estiran de lado a lado.
	wrap: { flexDirection: "row", gap: Spacing.sm, width: "100%", maxWidth: SAVE_BUTTON_MAX_WIDTH, alignSelf: "center" },
	column: { flex: 1, gap: Spacing.sm },
	totalRow: { flexDirection: "row", justifyContent: "space-between", gap: Spacing.sm },
	floatingWrap: { position: "absolute", left: 0, right: 0, flexDirection: "row", justifyContent: "center", gap: Spacing.sm },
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
	total: { flexShrink: 1, textAlign: "right" },
});
