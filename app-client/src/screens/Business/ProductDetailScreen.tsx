import { useState } from "react";
import { ActivityIndicator, StyleSheet, TouchableOpacity, View } from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { useNavigation, useRoute } from "@react-navigation/native";
import { useTabBarBottom } from "@coco/shared/components/FloatingTabBar";
import { SAVE_BUTTON_MAX_WIDTH } from "@coco/shared/components/FloatingSaveButton";
import { Text, TextInput } from "@coco/shared/components/Typography";
import { amountLabel, attachmentTitle } from "@coco/shared/core/productOptions";
import { AttachmentPicker } from "@/components/AttachmentPicker";
import { BorderRadius, FontSize, FontWeight, Spacing } from "@coco/shared/config/theme";
import type { Business } from "@coco/shared/core/entities";
import { attachmentUnits, cartItemUnitPrice, useAppStore } from "@coco/shared/hooks/useAppStore";
import { useTheme } from "@coco/shared/hooks/useTheme";
import { ProductDetailView } from "@coco/shared/storefront/ProductDetailView";
import { useProductSelection } from "@coco/shared/storefront/useProductSelection";
import { productHasOptions, type CatalogProduct } from "@/hooks/useBusinessCatalog";
import { useAddToCart } from "@/hooks/useAddToCart";
import { useBusinessById } from "@/hooks/useBusinessDirectory";
import { useProductDetail } from "@/hooks/useProductDetail";
import { toCartItem } from "@/utils/cartItem";
import { formatMoney } from "@/utils/orderUi";
import { shareProduct } from "@/utils/share";
import { productBlockReason } from "@/utils/productAvailability";

interface RouteParams {
	/** Si falta (enlace compartido) se carga por `businessId`. */
	business?: Business;
	businessId?: string;
	productId: string;
	/** Línea del carrito que se edita: la página arranca con sus extras, nota y cantidad, y «Actualizar» la reemplaza. */
	editLineId?: string;
}

/** Página de un producto: la vista compartida (foto, datos, opciones, nota, recomendados) más cantidad y «Agregar al carrito». */
export const ProductDetailScreen = () => {
	const navigation = useNavigation<any>();
	const { business: given, businessId, productId, editLineId: routeLineId } = useRoute<any>().params as RouteParams;
	// Un producto que ya está en el carrito con sus archivos se abre editando esa línea: se ven los archivos ya puestos.
	const [editLineId] = useState(() => {
		if (routeLineId) return routeLineId;
		const lines = useAppStore.getState().cart.filter((c) => c.productId === productId && c.attachments?.length);
		return lines.length === 1 ? lines[0].lineId : undefined;
	});
	const fetched = useBusinessById(given ? null : businessId);
	const business = given ?? fetched.business;
	const { colors } = useTheme();
	const bottom = useTabBarBottom();
	const { product, crossSells, loading, error } = useProductDetail(productId);
	const addToCart = useAddToCart(business?.id ?? "");
	const editing = useAppStore((s) =>
		editLineId ? [...s.cart, ...s.serviceCart].find((c) => c.lineId === editLineId) : undefined,
	);
	// Solo lo que tenía la línea al abrir: el carrito cambia al editar y no debe reiniciar la selección.
	const [initial] = useState(() =>
		editing ? { modifiers: editing.modifiers, note: editing.note ?? "", variantId: editing.variantId } : undefined,
	);
	const selection = useProductSelection(product, initial);
	const [chosen, setQuantity] = useState(editing?.quantity ?? 1);
	const [files, setFiles] = useState(editing?.attachments ?? []);
	const productCart = useAppStore((s) => s.cart);
	const reusable = [...new Map(productCart.filter((c) => c.lineId !== editLineId).flatMap((c) => c.attachments ?? []).map((a) => [a.id, a])).values()];
	const asked = product ? attachmentTitle(product) : null;
	const countBy = asked ? product!.attachmentCount : "manual";
	// Con archivos que cuentan (fotos, documentos) la cantidad sale de ellos.
	const counted = countBy !== "manual" && files.length > 0;
	const quantity = counted ? attachmentUnits(files, countBy) : chosen;
	const unread = countBy === "page" ? files.find((f) => !f.pages) : undefined;

	// Recomendados que ya se agregaron desde esta página (para mostrar la palomita).
	const [added, setAdded] = useState<string[]>([]);

	const goBack = () => navigation.goBack();

	// Entró por un enlace compartido: falta cargar el negocio antes de mostrar el producto.
	if (!business) {
		return (
			<View style={[styles.pending, { backgroundColor: colors.surfaceLight }]}>
				{fetched.loading ? (
					<ActivityIndicator size="large" color={colors.clientBg} />
				) : (
					<Text style={{ color: colors.textSecondaryLight, textAlign: "center", padding: Spacing.lg }}>
						{fetched.error ?? "Este producto no está disponible para tu dirección."}
					</Text>
				)}
			</View>
		);
	}

	const openSuggested = (p: CatalogProduct) => navigation.push("ProductDetail", { business, productId: p.id });

	// «+» de un recomendado: sin opciones se agrega directo; con opciones se abre su página para elegirlas.
	const quickAdd = (p: CatalogProduct) => {
		if (productHasOptions(p)) return openSuggested(p);
		addToCart(toCartItem(p), () => setAdded((prev) => (prev.includes(p.id) ? prev : [...prev, p.id])));
	};

	let footer = null;
	if (product) {
		const blocked = productBlockReason(business, product);
		const variant = selection.variant;
		// Precio de la línea con la cantidad elegida (variante, mayoreo y extras).
		// 99 es el tope de la plataforma cuando el negocio no fija uno; el inventario también limita.
		const cap = product.maxPerOrder ?? (countBy === "manual" ? 99 : 999);
		const maxQty = Math.min(cap, (variant ? variant.stock : product.stock) ?? cap);
		const problem =
			selection.variantProblem ??
			(selection.missing
				? `Elige una opción en «${selection.missing.name}»`
				: asked && product.attachmentRequired && files.length === 0
					? `Adjunta: ${asked}`
					: unread
						? `Escribe cuántas páginas tiene «${unread.name}»`
						: null);
		const canAdd = !blocked && !problem && quantity >= 1 && quantity <= maxQty;
		const item = () => toCartItem(product, quantity, selection.modifiers, selection.note, variant, asked ? files : []);
		const total = cartItemUnitPrice(item()) * quantity;
		// Sin ningún archivo un producto que lo exige no puede quedarse en el carrito: el botón lo quita.
		const removing = !!editing && !!asked && product.attachmentRequired && files.length === 0;
		const submit = () =>
			removing
				? (useAppStore.getState().removeFromCart(editing.lineId), goBack())
				: editing
				? (useAppStore.getState().replaceCartLine(editing.lineId, item()), goBack())
				: addToCart(item(), goBack);

		footer = (
			<View
				style={[
					styles.footer,
					{
						backgroundColor: colors.surfaceLight,
						borderTopColor: colors.borderLight,
						paddingBottom: Math.max(bottom, Spacing.md),
					},
				]}
			>
				<View style={styles.footerContent}>
				{!blocked && !removing && (!!problem || quantity > maxQty || product.saleUnit !== "piece") && (
					<Text style={{ color: problem || quantity > maxQty ? colors.warning : colors.textSecondaryLight, fontSize: FontSize.xs, textAlign: "center" }}>
						{problem ??
							(quantity > maxQty
								? `Máximo ${maxQty}`
								: `Total: ${amountLabel(product.saleUnit, quantity * product.unitStep)}`)}
					</Text>
				)}
				<View style={styles.footerRow}>
					{removing ? null : counted ? (
						<View style={[styles.stepper, styles.total, { backgroundColor: colors.inputBg }]}>
							<Text style={[styles.qty, { color: colors.textPrimaryLight }]}>{quantity}</Text>
							<Text style={{ color: colors.textSecondaryLight, fontSize: FontSize.sm }}>{countBy === "page" ? "hojas" : "pzas"}</Text>
						</View>
					) : (
					<View style={[styles.stepper, { backgroundColor: colors.inputBg }]}>
						<TouchableOpacity
							onPress={() => setQuantity((q) => Math.max(1, q - 1))}
							style={styles.stepBtn}
							hitSlop={6}
							accessibilityLabel="Quitar uno"
						>
							<Ionicons name="remove" size={20} color={colors.textPrimaryLight} />
						</TouchableOpacity>
						{/* Se puede teclear la cantidad (mayoreo). */}
						<TextInput
							value={quantity ? String(quantity) : ""}
							onChangeText={(t) => setQuantity(Number(t.replace(/\D/g, "")))}
							onEndEditing={() => setQuantity((q) => Math.min(Math.max(q, 1), Math.max(maxQty, 1)))}
							keyboardType="number-pad"
							maxLength={4}
							selectTextOnFocus
							style={[styles.qty, { color: colors.textPrimaryLight }]}
							accessibilityLabel="Cantidad"
						/>
						<TouchableOpacity
							onPress={() => setQuantity((q) => Math.min(maxQty, q + 1))}
							style={styles.stepBtn}
							disabled={quantity >= maxQty}
							hitSlop={6}
							accessibilityLabel="Agregar uno"
						>
							<Ionicons
								name="add"
								size={20}
								color={quantity >= maxQty ? colors.borderLight : colors.textPrimaryLight}
							/>
						</TouchableOpacity>
					</View>
					)}
					<TouchableOpacity
						style={[styles.addBtn, { backgroundColor: removing ? colors.error : colors.clientBg }, !canAdd && !removing && { opacity: 0.5 }]}
						onPress={submit}
						disabled={!canAdd && !removing}
						activeOpacity={0.8}
					>
						<Text style={{ color: colors.textOnPrimary, fontWeight: FontWeight.semibold, fontSize: FontSize.md }}>
							{removing ? "Quitar del carrito" : (blocked ?? `${editing ? "Actualizar carrito" : "Agregar al carrito"} · ${formatMoney(total)}`)}
						</Text>
					</TouchableOpacity>
				</View>
				</View>
			</View>
		);
	}

	return (
		<ProductDetailView
			business={business}
			product={product}
			crossSells={crossSells}
			loading={loading}
			error={error}
			selection={selection}
			onBack={goBack}
			onShare={product ? () => shareProduct(business, product) : undefined}
			onOpenSuggested={openSuggested}
			onQuickAdd={quickAdd}
			added={added}
			footer={footer}
			attachmentSlot={
				product && asked ? (
					<AttachmentPicker title={asked} countBy={countBy} required={product.attachmentRequired} files={files} onChange={setFiles} reusable={reusable} />
				) : undefined
			}
		/>
	);
};

const styles = StyleSheet.create({
	pending: { flex: 1, alignItems: "center", justifyContent: "center" },
	footer: { paddingHorizontal: Spacing.md, paddingTop: Spacing.sm, borderTopWidth: StyleSheet.hairlineWidth },
	// En tablet no se estira de lado a lado; el fondo del pie sí.
	footerContent: { width: "100%", maxWidth: SAVE_BUTTON_MAX_WIDTH, alignSelf: "center", gap: Spacing.xs },
	footerRow: { flexDirection: "row", alignItems: "center", gap: Spacing.sm },
	// Misma altura que el botón de agregar (addBtn).
	stepper: { flexDirection: "row", alignItems: "center", height: 48, gap: Spacing.xs, borderRadius: BorderRadius.md, paddingHorizontal: Spacing.xs },
	total: { paddingHorizontal: Spacing.md },
	stepBtn: { padding: Spacing.xs },
	qty: { fontSize: FontSize.lg, fontWeight: FontWeight.bold, minWidth: 36, padding: 0, textAlign: "center" },
	addBtn: { flex: 1, height: 48, borderRadius: BorderRadius.md, alignItems: "center", justifyContent: "center" },
});
