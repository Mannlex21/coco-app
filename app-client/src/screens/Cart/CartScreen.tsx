import { Stepper } from "@coco/shared/components/Stepper";
import { StickyFooter } from "@coco/shared/components/StickyFooter";
import { useNotice } from "@coco/shared/components/StickyFooter";
import { SoftKeyboardAvoidingView } from "@coco/shared/components/SoftKeyboardAvoidingView";
import {
	ActivityIndicator,
	FlatList,
	StyleSheet,
	TouchableOpacity,
	View,
} from "react-native";
import { Text } from "@coco/shared/components/Typography";
import { BusinessImage } from "@coco/shared/components/BusinessImage";
import { Ionicons } from "@expo/vector-icons";
import { useNavigation, useRoute } from "@react-navigation/native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { BorderRadius, FontSize, FontWeight, Spacing } from "@coco/shared/config/theme";
import { cartItemUnitPrice, countsFiles, useAppStore, type CartItem } from "@coco/shared/hooks/useAppStore";
import { useTheme } from "@coco/shared/hooks/useTheme";
import { ProductImage } from "@coco/shared/storefront/ProductImage";
import { useDialog } from "@coco/shared/providers";
import { NoteButton } from "@coco/shared/components/NoteButton";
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
	const notice = useNotice();
	// Dos listas: productos («Ver carrito») y servicios («Agendar»). Sin indicar cuál, la que tenga algo.
	const routeKind = (useRoute<any>().params as { kind?: "product" | "service" } | undefined)?.kind;
	const hasProducts = useAppStore((s) => s.cart.length > 0);
	const isService = (routeKind ?? (hasProducts ? "product" : "service")) === "service";
	const cart = useAppStore((s) => (isService ? s.serviceCart : s.cart));
	const businessId = useAppStore((s) => (isService ? s.serviceBusinessId : s.cartBusinessId));
	const total = cart.reduce((sum, i) => sum + cartItemUnitPrice(i) * i.quantity, 0);
	const note = useAppStore((s) => (isService ? s.serviceNote : s.cartNote));
	const { business, loading, error, refetch } = useBusinessById(businessId);
	// Sin negocio no se puede continuar: decir por qué (sin red → reintentar; si no, la base no lo deja ver:
	// suspendido o fuera del alcance de la dirección predeterminada).
	const unavailable = !business && !loading
		? error ?? "Este negocio no está disponible para tu dirección actual. Cambia tu dirección o vacía el carrito."
		: null;

	// El mínimo de compra es de los productos; las citas no lo llevan.
	const belowMinimum = !isService && !!business && total < business.minOrder;
	const confirmClear = () =>
		showDialog({
			title: "Vaciar carrito",
			message: "Se quitarán todos los artículos de tu carrito.",
			type: "options",
			intent: "error",
			confirmText: "Vaciar",
			onConfirm: () => useAppStore.getState().clearCart(isService ? "service" : "product"),
		});

	return (
		<SoftKeyboardAvoidingView style={[styles.container, { backgroundColor: colors.backgroundLight }]}>
			<ScreenHeader title={isService ? "Por agendar" : "Tu carrito"} onBack={() => navigation.goBack()} />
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
						// Android desmonta de la ventana las filas que salen del encuadre al abrirse el teclado; el modal de la nota
						// vive dentro del pie de esta lista y se cerraba con él (el teclado aparecía y se iba al instante).
						removeClippedSubviews={false}
						ListHeaderComponent={
							<View style={styles.bizRow}>
								{/* Logo, nombre y giro abren la tienda para agregar más. */}
								<TouchableOpacity
									style={styles.bizLink}
									disabled={!businessId}
									onPress={() => navigation.navigate("BusinessDetail", { businessId })}
									activeOpacity={0.7}
									accessibilityRole="button"
									accessibilityLabel="Abrir la tienda para agregar más"
								>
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
								</TouchableOpacity>
								<Text accessibilityRole="button" onPress={confirmClear} style={{ color: colors.error, fontWeight: FontWeight.semibold }}>
									Vaciar
								</Text>
							</View>
						}
						renderItem={({ item }) => (
							<CartLine
								item={item}
								onOpen={() => navigation.push("ProductDetail", { business, businessId, productId: item.productId, editLineId: item.lineId })}
							/>
						)}
						ListFooterComponent={
							<NoteButton
								title="Notas del pedido"
								placeholder="Agregar nota para el negocio"
								value={note}
								onChange={isService ? useAppStore.getState().setServiceNote : useAppStore.getState().setCartNote}
								maxLength={300}
							/>
						}
					/>
					<StickyFooter notice={notice} style={[styles.footer, { borderColor: colors.borderLight, paddingBottom: insets.bottom + Spacing.sm }]}>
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
							disabled={!business}
							onPress={() =>
								belowMinimum
									? notice.show("error", `El pedido mínimo es ${formatMoney(business!.minOrder)}`)
									: navigation.navigate("Checkout", { kind: isService ? "service" : "product" })
							}
						/>
					</StickyFooter>
				</>
			)}
		</SoftKeyboardAvoidingView>
	);
};

const CartLine = ({ item, onOpen }: { item: CartItem; onOpen: () => void }) => {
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
			<TouchableOpacity style={styles.lineTop} onPress={onOpen} activeOpacity={0.7} accessibilityRole="button" accessibilityLabel={`Ver ${item.productName}`}>
				{item.imageUrl ? (
					<ProductImage uri={item.imageUrl} style={styles.thumb} iconSize={24} />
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
					{!!item.note && (
						<Text style={{ color: colors.textSecondaryLight, fontSize: FontSize.sm, fontStyle: "italic" }} numberOfLines={2} ellipsizeMode="tail">
							{item.note}
						</Text>
					)}
					{!!item.attachmentLabel && (
						<Text
							style={{ fontSize: FontSize.sm, color: !item.attachments && item.attachmentRequired ? colors.warning : colors.textSecondaryLight }}
						>
							📎 {item.attachmentLabel}: {item.attachments?.map((a) => (countsFiles(item) ? `${a.name} (${item.countBy === "page" ? `${a.pages} pág × ` : "×"}${a.copies ?? 1})` : a.name)).join(", ") ?? (item.attachmentRequired ? "falta adjuntar" : "sin archivo")}
						</Text>
					)}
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
			</TouchableOpacity>

			<View style={styles.lineBottom}>
				<View style={styles.stepper}>
					{countsFiles(item) ? (
						<>
							<TouchableOpacity onPress={() => useAppStore.getState().removeFromCart(item.lineId)} hitSlop={8} accessibilityLabel={`Quitar ${item.productName}`}>
								<Ionicons name="trash-outline" size={26} color={colors.error} />
							</TouchableOpacity>
							<Text style={[styles.qty, { color: colors.textPrimaryLight }]}>{item.quantity}</Text>
							<Text onPress={onOpen} accessibilityRole="button" style={{ color: colors.clientBg, fontWeight: FontWeight.semibold }}>Cambiar</Text>
						</>
					) : (
						<Stepper
							small
							value={item.quantity}
							trash={item.quantity <= 1}
							onMinus={() => decrementItem(item.lineId)}
							onPlus={() => incrementItem(item.lineId)}
							plusDisabled={atMax}
							minusLabel={item.quantity <= 1 ? `Quitar ${item.productName}` : "Quitar uno"}
						/>
					)}
				</View>
			</View>
		</View>
	);
};

const styles = StyleSheet.create({
	container: { flex: 1 },
	bizRow: { flexDirection: "row", alignItems: "center", gap: Spacing.sm, marginBottom: Spacing.xs },
	bizLink: { flex: 1, flexDirection: "row", alignItems: "center", gap: Spacing.sm },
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
	footer: { paddingHorizontal: Spacing.md, paddingTop: Spacing.sm, gap: Spacing.sm, borderTopWidth: 1 },
	totalRow: { flexDirection: "row", justifyContent: "space-between", alignItems: "center" },
	total: { fontSize: FontSize.lg, fontWeight: FontWeight.bold },
});
