import { ScrollView, StyleSheet, TouchableOpacity, View } from "react-native";
import { lineText, lineUnits, measuredLine } from "@coco/shared/core/productOptions";
import { HeaderMenu } from "@coco/shared/components/HeaderMenu";
import { useIsTablet } from "@coco/shared/hooks/useIsTablet";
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
	 * header: iconos del encabezado con su panel (tablet y computadora). panel: dentro de una tarjeta angosta, uno bajo otro.
	 */
	variant?: Variant;
	/** Solo floating: separación entre la píldora y la barra de pestañas. */
	gap?: number;
	/** Solo los carritos de este negocio («Tu pedido»). Los de otro siguen en los iconos del encabezado. */
	businessId?: string;
	/** Solo el carrito de la pestaña que se ve (Productos o Servicios): cada uno se paga aparte. */
	kind?: Kind;
}

type Kind = "product" | "service";
type Variant = "bar" | "floating" | "header" | "panel";

/**
 * Accesos al carrito de productos y a los servicios por agendar. En el encabezado están siempre; en los pies y la
 * píldora solo aparecen los que tienen algo, con los montos y cantidades fuera del botón. Van lado a lado salvo en la
 * tarjeta, donde cada botón usa todo el ancho para medir igual haya uno o dos.
 */
export const CartBar = ({ variant = "bar", gap = 8, businessId, kind }: Props) => {
	const { colors } = useTheme();
	const insets = useSafeAreaInsets();
	const tabBarBottom = useTabBarBottom();
	const tablet = useIsTablet();
	const hasProducts = useAppStore((s) => kind !== "service" && s.cart.length > 0 && (!businessId || s.cartBusinessId === businessId));
	const hasServices = useAppStore((s) => kind !== "product" && s.serviceCart.length > 0 && (!businessId || s.serviceBusinessId === businessId));
	if (variant === "header") {
		return (
			<View style={styles.header}>
				<CartMenu kind="product" />
				<CartMenu kind="service" />
			</View>
		);
	}
	// En tablet y computadora los iconos del encabezado reemplazan a la píldora.
	if ((!hasProducts && !hasServices) || (tablet && variant === "floating")) return null;
	const buttons = (
		<>
			{hasProducts && <Button kind="product" variant={variant} />}
			{hasServices && <Button kind="service" variant={variant} />}
		</>
	);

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

/** Icono del encabezado: está siempre y despliega lo que hay, con el acceso a la pantalla completa. */
const CartMenu = ({ kind }: { kind: Kind }) => {
	const { colors } = useTheme();
	const navigation = useNavigation<any>();
	const isService = kind === "service";
	const list = useAppStore((s) => (isService ? s.serviceCart : s.cart));
	const count = list.reduce((n, i) => n + lineUnits(i.quantity, !!i.sale), 0);
	const total = list.reduce((sum, i) => sum + cartItemUnitPrice(i) * i.quantity, 0);
	const title = isService ? "Por agendar" : "Tu carrito";

	return (
		<HeaderMenu
			icon={isService ? "calendar-outline" : "cart-outline"}
			title={title}
			label={count > 0 ? `${title}, ${countOf(count, isService ? "servicio" : "artículo")}` : title}
			badge={count}
			badgeColor={colors.clientBg}
		>
			{(close) =>
				list.length === 0 ? (
					<Text style={[styles.menuEmpty, { color: colors.textSecondaryLight }]}>
						{isService ? "No tienes servicios por agendar." : "Tu carrito está vacío."}
					</Text>
				) : (
					<>
						<ScrollView contentContainerStyle={styles.menuList}>
							{list.map((i) => (
								<View key={i.lineId} style={styles.totalRow}>
									<Text style={{ flex: 1, color: colors.textPrimaryLight }} numberOfLines={2}>
										{lineText(i.quantity, i.productName, measuredLine(i.productName, i.quantity, i.sale?.unit))}
									</Text>
									<Text style={{ color: colors.textPrimaryLight }}>{formatMoney(cartItemUnitPrice(i) * i.quantity)}</Text>
								</View>
							))}
						</ScrollView>
						<View style={[styles.menuFooter, { borderColor: colors.borderLight }]}>
							<View style={styles.totalRow}>
								<Text style={{ color: colors.textSecondaryLight }}>Subtotal</Text>
								<Text {...FIT_LINE} style={[styles.label, styles.total, { color: colors.textPrimaryLight }]}>{formatMoney(total)}</Text>
							</View>
							<PrimaryButton
								title={isService ? "Agendar" : "Ver carrito"}
								onPress={() => {
									close();
									navigation.navigate("Cart", { kind });
								}}
							/>
						</View>
					</>
				)
			}
		</HeaderMenu>
	);
};

const Button = ({ kind, variant }: { kind: Kind; variant: Variant }) => {
	const { colors } = useTheme();
	const navigation = useNavigation<any>();
	const list = useAppStore((s) => (kind === "service" ? s.serviceCart : s.cart));
	const count = list.reduce((n, i) => n + lineUnits(i.quantity, !!i.sale), 0);
	const total = list.reduce((sum, i) => sum + cartItemUnitPrice(i) * i.quantity, 0);
	const label = kind === "service" ? "Agendar" : "Ver carrito";
	const open = () => navigation.navigate("Cart", { kind });
	if (variant === "bar" || variant === "panel") {
		return (
			<View style={[styles.column, variant === "bar" && styles.share]}>
				<View style={styles.totalRow}>
					<Text style={{ color: colors.textSecondaryLight }}>{countOf(count, kind === "service" ? "servicio" : "artículo")}</Text>
					<Text {...FIT_LINE} style={[styles.label, styles.total, { color: colors.textPrimaryLight }]}>{formatMoney(total)}</Text>
				</View>
				<PrimaryButton title={label} onPress={open} />
			</View>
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
	panel: { gap: Spacing.sm },
	footer: { paddingHorizontal: Spacing.md, paddingTop: Spacing.sm, borderTopWidth: StyleSheet.hairlineWidth },
	// En tablet los botones no se estiran de lado a lado.
	wrap: { flexDirection: "row", gap: Spacing.sm, width: "100%", maxWidth: SAVE_BUTTON_MAX_WIDTH, alignSelf: "center" },
	column: { gap: Spacing.xs },
	share: { flex: 1 },
	totalRow: { flexDirection: "row", justifyContent: "space-between", gap: Spacing.sm },
	menuEmpty: { padding: Spacing.lg },
	menuList: { padding: Spacing.lg, gap: Spacing.md },
	menuFooter: { padding: Spacing.lg, gap: Spacing.sm, borderTopWidth: 1 },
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
