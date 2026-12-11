import { useMemo, useState } from "react";
import {
	ActivityIndicator,
	Image,
	KeyboardAvoidingView,
	Platform,
	ScrollView,
	StyleSheet,
	TouchableOpacity,
	View,
} from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { useNavigation, useRoute } from "@react-navigation/native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { Text, TextInput } from "@coco/shared/components/Typography";
import { BorderRadius, FontSize, FontWeight, Spacing } from "@coco/shared/config/theme";
import { PRODUCT_TAGS } from "@coco/shared/core/entities/Product";
import type { Business } from "@coco/shared/core/entities";
import { useTheme } from "@coco/shared/hooks/useTheme";
import type { CatalogProduct } from "@/hooks/useBusinessCatalog";
import { useAddToCart } from "@/hooks/useAddToCart";
import { useProductDetail, type CrossSellGroup } from "@/hooks/useProductDetail";
import { toCartItem } from "@/utils/cartItem";
import { formatMoney } from "@/utils/orderUi";
import { productBlockReason } from "@/utils/productAvailability";

interface RouteParams {
	business: Business;
	productId: string;
}

/** Página de un producto: foto, datos, opciones, nota, cantidad y las ventas cruzadas que recomienda el negocio. */
export const ProductDetailScreen = () => {
	const navigation = useNavigation<any>();
	const { business, productId } = useRoute<any>().params as RouteParams;
	const { colors } = useTheme();
	const insets = useSafeAreaInsets();
	const { product, crossSells, loading, error } = useProductDetail(productId);
	const addToCart = useAddToCart(business.id);

	const [picked, setPicked] = useState<Record<string, string[]>>({});
	const [quantity, setQuantity] = useState(1);
	const [note, setNote] = useState("");
	// Recomendados que ya se agregaron desde esta página (para mostrar la palomita).
	const [added, setAdded] = useState<string[]>([]);

	const toggle = (groupId: string, optionId: string, max: number) =>
		setPicked((prev) => {
			const current = prev[groupId] ?? [];
			if (current.includes(optionId)) return { ...prev, [groupId]: current.filter((id) => id !== optionId) };
			// Con máximo 1 la opción se comporta como radio.
			if (max === 1) return { ...prev, [groupId]: [optionId] };
			if (current.length >= max) return prev;
			return { ...prev, [groupId]: [...current, optionId] };
		});

	const modifiers = useMemo(
		() =>
			(product?.groups ?? []).flatMap((g) =>
				g.choices
					.filter((c) => (picked[g.id] ?? []).includes(c.id))
					.map((c) => ({ name: c.name, price: c.extraPrice ?? 0 })),
			),
		[product, picked],
	);

	const goBack = () => navigation.goBack();

	if (loading || !product) {
		return (
			<View style={[styles.centered, { backgroundColor: colors.surfaceLight }]}>
				<BackButton onPress={goBack} top={insets.top + Spacing.sm} />
				{loading ? (
					<ActivityIndicator size="large" color={colors.clientBg} />
				) : (
					<Text style={{ color: colors.textSecondaryLight, textAlign: "center", padding: Spacing.lg }}>
						{error ?? "Este producto ya no está disponible."}
					</Text>
				)}
			</View>
		);
	}

	const blocked = productBlockReason(business, product);
	const missing = product.groups.find((g) => (picked[g.id]?.length ?? 0) < g.minSelectable);
	const unit = product.price + modifiers.reduce((s, m) => s + m.price, 0);
	// 99 es el tope de la plataforma cuando el negocio no fija uno; el inventario también limita.
	const maxQty = Math.min(product.maxPerOrder ?? 99, product.stock ?? 99);
	const isService = product.kind === "service";
	const canAdd = !blocked && !missing;

	const submit = () => addToCart(toCartItem(product, quantity, modifiers, note), goBack);

	const openSuggested = (p: CatalogProduct) =>
		navigation.push("ProductDetail", { business, productId: p.id });

	// «+» de un recomendado: sin opciones se agrega directo; con opciones se abre su página para elegirlas.
	const quickAdd = (p: CatalogProduct) => {
		if (p.groups.length > 0) return openSuggested(p);
		addToCart(toCartItem(p), () => setAdded((prev) => (prev.includes(p.id) ? prev : [...prev, p.id])));
	};

	return (
		<KeyboardAvoidingView
			style={{ flex: 1, backgroundColor: colors.surfaceLight }}
			behavior={Platform.OS === "ios" ? "padding" : undefined}
		>
			<ScrollView
				keyboardShouldPersistTaps="handled"
				showsVerticalScrollIndicator={false}
				contentContainerStyle={{ paddingBottom: Spacing.xl }}
			>
				<View>
					{product.imageUrl ? (
						<Image source={{ uri: product.imageUrl }} style={styles.hero} />
					) : !product.showImage ? (
						<View style={{ height: insets.top + 56 }} />
					) : (
						<View style={[styles.hero, styles.heroPlain, { backgroundColor: colors.inputBg }]}>
							<Ionicons name="restaurant-outline" size={48} color={colors.textSecondaryLight} />
						</View>
					)}
					<BackButton onPress={goBack} top={insets.top + Spacing.sm} />
				</View>

				<View style={styles.section}>
					<Text style={[styles.title, { color: colors.textPrimaryLight }]}>{product.name}</Text>
					<View style={styles.priceRow}>
						<Text style={[styles.price, { color: colors.textPrimaryLight }]}>
							{product.priceType === "estimated" ? "Desde " : ""}
							{formatMoney(product.price)}
						</Text>
						{product.compareAtPrice != null && product.compareAtPrice > product.price && (
							<Text style={{ color: colors.textSecondaryLight, textDecorationLine: "line-through" }}>
								{formatMoney(product.compareAtPrice)}
							</Text>
						)}
					</View>
					{!!product.description && (
						<Text style={{ color: colors.textSecondaryLight, fontSize: FontSize.md }}>{product.description}</Text>
					)}
					<View style={styles.chips}>
						{product.tags.map((tag) => (
							<View key={tag} style={[styles.chip, { backgroundColor: colors.inputBg }]}>
								<Text style={{ color: colors.textPrimaryLight, fontSize: FontSize.sm }}>
									{PRODUCT_TAGS.find((t) => t.value === tag)?.label ?? tag}
								</Text>
							</View>
						))}
						{product.calories != null && (
							<View style={[styles.chip, { backgroundColor: colors.inputBg }]}>
								<Text style={{ color: colors.textPrimaryLight, fontSize: FontSize.sm }}>
									{product.calories} cal
								</Text>
							</View>
						)}
					</View>
					{!!blocked && (
						<Text style={{ color: colors.error, fontWeight: FontWeight.semibold }}>{blocked}</Text>
					)}
				</View>

				{product.groups.map((g) => (
					<View key={g.id} style={[styles.block, { borderTopColor: colors.borderLight }]}>
						<Text style={[styles.blockTitle, { color: colors.textPrimaryLight }]}>
							{g.name}
							<Text style={{ color: colors.textSecondaryLight, fontWeight: FontWeight.regular, fontSize: FontSize.sm }}>
								{g.minSelectable > 0 ? " · Obligatorio" : " · Opcional"}
								{g.maxSelectable > 1 ? ` · hasta ${g.maxSelectable}` : ""}
							</Text>
						</Text>
						{g.choices.map((c) => {
							const on = (picked[g.id] ?? []).includes(c.id);
							return (
								<TouchableOpacity
									key={c.id}
									style={[styles.option, { borderColor: on ? colors.clientBg : colors.borderLight }]}
									onPress={() => toggle(g.id, c.id, g.maxSelectable)}
									activeOpacity={0.7}
								>
									<Ionicons
										name={on ? "checkmark-circle" : "ellipse-outline"}
										size={22}
										color={on ? colors.clientBg : colors.textSecondaryLight}
									/>
									<Text style={[styles.optionName, { color: colors.textPrimaryLight }]}>{c.name}</Text>
									{!!c.extraPrice && (
										<Text style={{ color: colors.textSecondaryLight }}>+{formatMoney(c.extraPrice)}</Text>
									)}
								</TouchableOpacity>
							);
						})}
					</View>
				))}

				{!isService && (
					<View style={[styles.block, { borderTopColor: colors.borderLight }]}>
						<Text style={[styles.blockTitle, { color: colors.textPrimaryLight }]}>Instrucciones especiales</Text>
						<TextInput
							style={[styles.note, { backgroundColor: colors.inputBg, color: colors.textPrimaryLight }]}
							placeholder="Agrega una nota"
							placeholderTextColor={colors.textSecondaryLight}
							value={note}
							onChangeText={setNote}
							maxLength={200}
							multiline
						/>
						<Text style={{ color: colors.textSecondaryLight, fontSize: FontSize.sm }}>
							Es posible que se cobren extras.
						</Text>
					</View>
				)}

				{crossSells.map((group) => (
					<CrossSellSection
						key={group.id}
						group={group}
						business={business}
						added={added}
						onOpen={openSuggested}
						onAdd={quickAdd}
					/>
				))}
			</ScrollView>

			<View
				style={[
					styles.footer,
					{
						backgroundColor: colors.surfaceLight,
						borderTopColor: colors.borderLight,
						paddingBottom: Math.max(insets.bottom, Spacing.md),
					},
				]}
			>
				{!!missing && !blocked && (
					<Text style={{ color: colors.warning, fontSize: FontSize.xs, textAlign: "center" }}>
						Elige una opción en «{missing.name}»
					</Text>
				)}
				<View style={styles.footerRow}>
					<View style={[styles.stepper, { backgroundColor: colors.inputBg }]}>
						<TouchableOpacity
							onPress={() => setQuantity((q) => Math.max(1, q - 1))}
							style={styles.stepBtn}
							hitSlop={6}
							accessibilityLabel="Quitar uno"
						>
							<Ionicons name="remove" size={20} color={colors.textPrimaryLight} />
						</TouchableOpacity>
						<Text style={[styles.qty, { color: colors.textPrimaryLight }]}>{quantity}</Text>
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
					<TouchableOpacity
						style={[styles.addBtn, { backgroundColor: colors.clientBg }, !canAdd && { opacity: 0.5 }]}
						onPress={submit}
						disabled={!canAdd}
						activeOpacity={0.8}
					>
						<Text style={{ color: colors.textOnPrimary, fontWeight: FontWeight.semibold, fontSize: FontSize.md }}>
							{blocked ?? `Agregar ${quantity} al carrito · ${formatMoney(unit * quantity)}`}
						</Text>
					</TouchableOpacity>
				</View>
			</View>
		</KeyboardAvoidingView>
	);
};

const BackButton = ({ onPress, top }: { onPress: () => void; top: number }) => {
	const { colors } = useTheme();
	return (
		<TouchableOpacity
			style={[styles.back, { top, backgroundColor: colors.surfaceLight, borderColor: colors.borderLight }]}
			onPress={onPress}
			accessibilityLabel="Regresar"
		>
			<Ionicons name="arrow-back" size={22} color={colors.textPrimaryLight} />
		</TouchableOpacity>
	);
};

const CrossSellSection = ({
	group,
	business,
	added,
	onOpen,
	onAdd,
}: {
	group: CrossSellGroup;
	business: Business;
	added: string[];
	onOpen: (p: CatalogProduct) => void;
	onAdd: (p: CatalogProduct) => void;
}) => {
	const { colors } = useTheme();

	const plus = (p: CatalogProduct, blocked: string | null, style?: object) =>
		blocked ? null : (
			<TouchableOpacity
				style={[styles.plus, { backgroundColor: colors.surfaceLight, borderColor: colors.borderLight }, style]}
				onPress={() => onAdd(p)}
				hitSlop={6}
				accessibilityLabel={`Agregar ${p.name}`}
			>
				<Ionicons
					name={added.includes(p.id) ? "checkmark" : "add"}
					size={22}
					color={added.includes(p.id) ? colors.clientBg : colors.textPrimaryLight}
				/>
			</TouchableOpacity>
		);

	return (
		<View style={[styles.block, { borderTopColor: colors.borderLight }]}>
			<Text style={[styles.blockTitle, { color: colors.textPrimaryLight }]}>{group.title}</Text>
			{group.layout === "grid" ? (
				<ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: Spacing.sm }}>
					{group.items.map((p) => {
						const blocked = productBlockReason(business, p);
						return (
							<TouchableOpacity key={p.id} style={styles.card} onPress={() => onOpen(p)} activeOpacity={0.8}>
								<View style={[styles.cardImage, { backgroundColor: colors.inputBg }]}>
									{!!p.imageUrl && <Image source={{ uri: p.imageUrl }} style={styles.cardImage} />}
									{plus(p, blocked, styles.plusOnCard)}
								</View>
								<Text style={{ color: colors.textPrimaryLight, fontWeight: FontWeight.semibold }} numberOfLines={2}>
									{p.name}
								</Text>
								<Text style={{ color: blocked ? colors.error : colors.textSecondaryLight }}>
									{blocked ?? formatMoney(p.price)}
								</Text>
							</TouchableOpacity>
						);
					})}
				</ScrollView>
			) : (
				group.items.map((p, i) => {
					const blocked = productBlockReason(business, p);
					return (
						<TouchableOpacity
							key={p.id}
							style={[
								styles.suggested,
								i > 0 && { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: colors.borderLight },
							]}
							onPress={() => onOpen(p)}
							activeOpacity={0.7}
						>
							<View style={[styles.thumb, { backgroundColor: colors.inputBg }]}>
								{!!p.imageUrl && <Image source={{ uri: p.imageUrl }} style={styles.thumb} />}
							</View>
							<View style={{ flex: 1, gap: 2 }}>
								<Text style={{ color: colors.textPrimaryLight, fontSize: FontSize.md }} numberOfLines={2}>
									{p.name}
								</Text>
								<Text style={{ color: blocked ? colors.error : colors.textSecondaryLight }}>
									{blocked ?? formatMoney(p.price)}
								</Text>
							</View>
							{plus(p, blocked)}
						</TouchableOpacity>
					);
				})
			)}
		</View>
	);
};

const styles = StyleSheet.create({
	centered: { flex: 1, alignItems: "center", justifyContent: "center" },
	hero: { width: "100%", height: 280 },
	heroPlain: { alignItems: "center", justifyContent: "center" },
	back: {
		position: "absolute",
		left: Spacing.md,
		width: 40,
		height: 40,
		borderRadius: 20,
		alignItems: "center",
		justifyContent: "center",
		borderWidth: StyleSheet.hairlineWidth,
	},
	section: { padding: Spacing.md, gap: Spacing.sm },
	title: { fontSize: FontSize.xxl, fontWeight: FontWeight.bold },
	priceRow: { flexDirection: "row", alignItems: "baseline", gap: Spacing.sm },
	price: { fontSize: FontSize.xl, fontWeight: FontWeight.bold },
	chips: { flexDirection: "row", flexWrap: "wrap", gap: Spacing.xs },
	chip: { paddingHorizontal: Spacing.sm, paddingVertical: 4, borderRadius: BorderRadius.sm },
	block: { padding: Spacing.md, gap: Spacing.sm, borderTopWidth: 8 },
	blockTitle: { fontSize: FontSize.lg, fontWeight: FontWeight.bold },
	option: {
		flexDirection: "row",
		alignItems: "center",
		gap: Spacing.sm,
		padding: Spacing.sm,
		borderWidth: 1,
		borderRadius: BorderRadius.md,
	},
	optionName: { flex: 1, fontSize: FontSize.md },
	note: {
		minHeight: 90,
		padding: Spacing.md,
		borderRadius: BorderRadius.md,
		textAlignVertical: "top",
		fontSize: FontSize.md,
	},
	suggested: { flexDirection: "row", alignItems: "center", gap: Spacing.md, paddingVertical: Spacing.sm },
	thumb: { width: 64, height: 64, borderRadius: BorderRadius.sm, overflow: "hidden" },
	plus: {
		width: 36,
		height: 36,
		borderRadius: 18,
		alignItems: "center",
		justifyContent: "center",
		borderWidth: StyleSheet.hairlineWidth,
	},
	plusOnCard: { position: "absolute", right: Spacing.xs, bottom: Spacing.xs },
	card: { width: 150, gap: 2 },
	cardImage: { width: 150, height: 150, borderRadius: BorderRadius.md, overflow: "hidden" },
	footer: { paddingHorizontal: Spacing.md, paddingTop: Spacing.sm, borderTopWidth: StyleSheet.hairlineWidth, gap: Spacing.xs },
	footerRow: { flexDirection: "row", alignItems: "center", gap: Spacing.sm },
	stepper: { flexDirection: "row", alignItems: "center", gap: Spacing.xs, borderRadius: BorderRadius.md, paddingHorizontal: Spacing.xs },
	stepBtn: { padding: Spacing.xs },
	qty: { fontSize: FontSize.lg, fontWeight: FontWeight.bold, minWidth: 24, textAlign: "center" },
	addBtn: { flex: 1, height: 48, borderRadius: BorderRadius.md, alignItems: "center", justifyContent: "center" },
});
