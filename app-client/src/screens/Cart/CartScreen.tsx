import {
	ActivityIndicator,
	KeyboardAvoidingView,
	FlatList,
	Image,
	StyleSheet,
	TouchableOpacity,
	View,
} from "react-native";
import { Text } from "@coco/shared/components/Typography";
import { BusinessImage } from "@coco/shared/components/BusinessImage";
import { Ionicons } from "@expo/vector-icons";
import { useNavigation } from "@react-navigation/native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { BorderRadius, FontSize, FontWeight, Spacing } from "@coco/shared/config/theme";
import { cartItemUnitPrice, useAppStore, type CartItem } from "@coco/shared/hooks/useAppStore";
import { useTheme } from "@coco/shared/hooks/useTheme";
import { useDialog } from "@coco/shared/providers";
import { InputField } from "@coco/shared/components/InputField";
import { EmptyState } from "@coco/shared/components/EmptyState";
import { PrimaryButton } from "@coco/shared/components/PrimaryButton";
import { ScreenHeader } from "@coco/shared/components/ScreenHeader";
import { useBusinessById } from "@/hooks/useBusinessDirectory";
import { formatMoney } from "@/utils/orderUi";

export const CartScreen = () => {
	const { colors } = useTheme();
	const navigation = useNavigation<any>();
	const insets = useSafeAreaInsets();
	const { showDialog } = useDialog();
	const cart = useAppStore((s) => s.cart);
	const businessId = useAppStore((s) => s.cartBusinessId);
	const total = useAppStore((s) => s.cartTotal());
	const note = useAppStore((s) => s.cartNote);
	const { business, loading, error, refetch } = useBusinessById(businessId);
	// Sin negocio no se puede continuar: decir por qué (sin red → reintentar; si no, la base no lo deja ver:
	// suspendido o fuera del alcance de la dirección predeterminada).
	const unavailable = !business && !loading
		? error ?? "Este negocio no está disponible para tu dirección actual. Cambia tu dirección o vacía el carrito."
		: null;

	const belowMinimum = !!business && total < business.minOrder;
	const isService = cart.length > 0 && cart.every((i) => i.kind === "service");
	const confirmClear = () =>
		showDialog({
			title: "Vaciar carrito",
			message: "Se quitarán todos los artículos de tu carrito.",
			type: "options",
			intent: "error",
			confirmText: "Vaciar",
			onConfirm: () => useAppStore.getState().clearCart(),
		});

	return (
		<KeyboardAvoidingView behavior="padding" style={[styles.container, { backgroundColor: colors.backgroundLight }]}>
			<ScreenHeader title="Tu carrito" onBack={() => navigation.goBack()} />
			{cart.length === 0 ? (
				<EmptyState
					isFiltering={false}
					colors={colors}
					title="Tu carrito está vacío"
					description="Agrega productos o servicios de un negocio para continuar."
				/>
			) : (
				<>
					<FlatList
						data={cart}
						keyExtractor={(i) => i.lineId}
						contentContainerStyle={{ padding: Spacing.lg, gap: Spacing.md }}
						keyboardShouldPersistTaps="handled"
						ListHeaderComponent={
							<View style={styles.bizRow}>
								<BusinessImage kind="logo" uri={business?.logoUrl} style={styles.bizLogo} />
								<View style={{ flex: 1 }}>
									{loading ? (
										<ActivityIndicator color={colors.clientBg} />
									) : (
										<Text style={[styles.biz, { color: colors.textPrimaryLight }]} numberOfLines={1}>
											{business?.name ?? "Tu pedido"}
										</Text>
									)}
									<Text style={{ color: colors.textSecondaryLight, fontSize: FontSize.sm }}>
										{isService ? "Servicios por agendar" : "Productos"}
									</Text>
								</View>
								<Text accessibilityRole="button" onPress={confirmClear} style={{ color: colors.error, fontWeight: FontWeight.semibold }}>
									Vaciar
								</Text>
							</View>
						}
						renderItem={({ item }) => <CartLine item={item} />}
						ListFooterComponent={
							<InputField
								label="Notas del pedido (opcional)"
								value={note}
								onChangeText={useAppStore.getState().setCartNote}
								placeholder="Algo que el negocio deba saber"
								multiline
								maxLength={300}
							/>
						}
					/>
					<View style={[styles.footer, { borderColor: colors.borderLight, paddingBottom: insets.bottom + Spacing.md }]}>
						<View style={styles.totalRow}>
							<Text style={{ color: colors.textSecondaryLight }}>Subtotal</Text>
							<Text style={[styles.total, { color: colors.textPrimaryLight }]}>{formatMoney(total)}</Text>
						</View>
						{unavailable && (
							<View style={styles.totalRow}>
								<Text style={{ flex: 1, color: colors.warning, fontSize: FontSize.sm }}>{unavailable}</Text>
								{error && (
									<Text accessibilityRole="button" onPress={refetch} style={{ color: colors.clientBg, fontWeight: FontWeight.bold }}>
										Reintentar
									</Text>
								)}
							</View>
						)}
						{belowMinimum && (
							<Text style={{ color: colors.warning, fontSize: FontSize.sm }}>
								El pedido mínimo de este negocio es {formatMoney(business!.minOrder)}.
							</Text>
						)}
						<PrimaryButton
							title="Continuar"
							disabled={!business || belowMinimum}
							onPress={() => navigation.navigate("Checkout")}
						/>
					</View>
				</>
			)}
		</KeyboardAvoidingView>
	);
};

const CartLine = ({ item }: { item: CartItem }) => {
	const { colors } = useTheme();
	const { incrementItem, decrementItem } = useAppStore.getState();
	const atMax = item.quantity >= (item.maxPerOrder ?? Infinity);
	const isService = item.kind === "service";

	const details = [
		isService && item.durationMinutes ? `${item.durationMinutes} min` : null,
		item.isEstimate ? "Precio aproximado" : null,
		item.maxPerOrder != null ? `Máx. ${item.maxPerOrder} por pedido` : null,
	].filter(Boolean);

	return (
		<View style={[styles.line, { borderColor: colors.borderLight, backgroundColor: colors.surfaceLight }]}>
			<View style={styles.lineTop}>
				{item.imageUrl ? (
					<Image source={{ uri: item.imageUrl }} style={styles.thumb} />
				) : item.showImage === false ? null : (
					<View style={[styles.thumb, { backgroundColor: colors.inputBg, alignItems: "center", justifyContent: "center" }]}>
						<Ionicons name={isService ? "calendar-outline" : "fast-food-outline"} size={26} color={colors.textSecondaryLight} />
					</View>
				)}
				<View style={{ flex: 1, gap: 2 }}>
					<Text style={[styles.name, { color: colors.textPrimaryLight }]}>{item.productName}</Text>
					{item.modifiers.map((m) => (
						<Text key={m.name} style={{ color: colors.textSecondaryLight, fontSize: FontSize.sm }}>
							+ {m.name}
							{m.price > 0 ? ` (${formatMoney(m.price)})` : ""}
						</Text>
					))}
					{details.length > 0 && (
						<Text style={{ color: colors.textSecondaryLight, fontSize: FontSize.xs }}>{details.join(" · ")}</Text>
					)}
					<Text style={{ color: colors.textSecondaryLight, fontSize: FontSize.sm }}>
						{formatMoney(cartItemUnitPrice(item))} c/u
					</Text>
				</View>
				<Text style={[styles.lineTotal, { color: colors.textPrimaryLight }]}>
					{formatMoney(cartItemUnitPrice(item) * item.quantity)}
				</Text>
			</View>

			<View style={styles.lineBottom}>
				<View style={styles.stepper}>
					<TouchableOpacity onPress={() => decrementItem(item.lineId)} hitSlop={8}>
						<Ionicons
							name={item.quantity <= 1 ? "trash-outline" : "remove-circle-outline"}
							size={26}
							color={item.quantity <= 1 ? colors.error : colors.textPrimaryLight}
						/>
					</TouchableOpacity>
					<Text style={[styles.qty, { color: colors.textPrimaryLight }]}>{item.quantity}</Text>
					<TouchableOpacity onPress={() => incrementItem(item.lineId)} disabled={atMax} hitSlop={8}>
						<Ionicons name="add-circle-outline" size={26} color={atMax ? colors.borderLight : colors.textPrimaryLight} />
					</TouchableOpacity>
				</View>
			</View>
		</View>
	);
};

const styles = StyleSheet.create({
	container: { flex: 1 },
	bizRow: { flexDirection: "row", alignItems: "center", gap: Spacing.sm, marginBottom: Spacing.xs },
	bizLogo: { width: 40, height: 40, borderRadius: BorderRadius.md },
	biz: { fontSize: FontSize.lg, fontWeight: FontWeight.bold },
	line: { padding: Spacing.md, gap: Spacing.sm, borderWidth: 1, borderRadius: BorderRadius.lg },
	lineTop: { flexDirection: "row", gap: Spacing.md },
	thumb: { width: 64, height: 64, borderRadius: BorderRadius.md },
	name: { fontSize: FontSize.md, fontWeight: FontWeight.bold },
	lineTotal: { fontSize: FontSize.md, fontWeight: FontWeight.bold },
	lineBottom: { flexDirection: "row", alignItems: "center", justifyContent: "flex-end", gap: Spacing.md },
	stepper: { flexDirection: "row", alignItems: "center", gap: Spacing.sm },
	qty: { fontSize: FontSize.md, fontWeight: FontWeight.bold, minWidth: 22, textAlign: "center" },
	footer: { padding: Spacing.lg, gap: Spacing.sm, borderTopWidth: 1 },
	totalRow: { flexDirection: "row", justifyContent: "space-between", alignItems: "center" },
	total: { fontSize: FontSize.lg, fontWeight: FontWeight.bold },
});
