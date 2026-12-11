import { ActivityIndicator, Image, KeyboardAvoidingView, Platform, ScrollView, StyleSheet, TouchableOpacity, View } from "react-native";
import type { ReactNode } from "react";
import { Ionicons } from "@expo/vector-icons";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { Text, TextInput } from "@coco/shared/components/Typography";
import { BorderRadius, FontSize, FontWeight, Spacing } from "@coco/shared/config/theme";
import { PRODUCT_TAGS } from "@coco/shared/core/entities/Product";
import type { Business } from "@coco/shared/core/entities";
import { useTheme } from "@coco/shared/hooks/useTheme";
import { formatMoney } from "./format";
import { productBlockReason } from "./productAvailability";
import type { CatalogProduct } from "./useBusinessCatalog";
import type { CrossSellGroup } from "./useProductDetail";
import type { ProductSelection } from "./useProductSelection";

interface Props {
	business: Business;
	product: CatalogProduct | null;
	crossSells: CrossSellGroup[];
	loading: boolean;
	error: string | null;
	selection: ProductSelection;
	onBack: () => void;
	/** Abre la página de un recomendado. */
	onOpenSuggested: (p: CatalogProduct) => void;
	/** «+» de un recomendado. Sin esto no hay botones de carrito (vista previa). */
	onQuickAdd?: (p: CatalogProduct) => void;
	/** Recomendados ya agregados desde esta página (muestran palomita). */
	added?: string[];
	/** Pie fijo bajo el contenido: cantidad y «Agregar al carrito» en app-clientes. */
	footer?: ReactNode;
}

/**
 * Página de un producto como la ve el cliente: foto, datos, opciones, instrucciones especiales y las ventas
 * cruzadas que recomienda el negocio. La usan app-clientes (con carrito en el pie) y la vista previa de
 * app-negocios (sin carrito).
 */
export const ProductDetailView = ({
	business,
	product,
	crossSells,
	loading,
	error,
	selection,
	onBack,
	onOpenSuggested,
	onQuickAdd,
	added = [],
	footer,
}: Props) => {
	const { colors } = useTheme();
	const insets = useSafeAreaInsets();

	if (loading || !product) {
		return (
			<View style={[styles.centered, { backgroundColor: colors.surfaceLight }]}>
				<BackButton onPress={onBack} top={insets.top + Spacing.sm} />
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
	const isService = product.kind === "service";

	return (
		<KeyboardAvoidingView
			style={{ flex: 1, backgroundColor: colors.surfaceLight }}
			behavior={Platform.OS === "ios" ? "padding" : undefined}
		>
			<ScrollView
				keyboardShouldPersistTaps="handled"
				showsVerticalScrollIndicator={false}
				// Con pie, éste ya libera la barra del sistema; sin pie (vista previa) el contenido la libera por su cuenta.
				contentContainerStyle={{ paddingBottom: Spacing.xl + (footer ? 0 : insets.bottom) }}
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
					<BackButton onPress={onBack} top={insets.top + Spacing.sm} />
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
							const on = (selection.picked[g.id] ?? []).includes(c.id);
							return (
								<TouchableOpacity
									key={c.id}
									style={[styles.option, { borderColor: on ? colors.clientBg : colors.borderLight }]}
									onPress={() => selection.toggle(g.id, c.id, g.maxSelectable)}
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
							value={selection.note}
							onChangeText={selection.setNote}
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
						onOpen={onOpenSuggested}
						onAdd={onQuickAdd}
					/>
				))}
			</ScrollView>
			{footer}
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
	/** Sin `onAdd` los recomendados no llevan el botón «+» (vista previa). */
	onAdd?: (p: CatalogProduct) => void;
}) => {
	const { colors } = useTheme();

	const plus = (p: CatalogProduct, blocked: string | null, style?: object) =>
		blocked || !onAdd ? null : (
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
});
