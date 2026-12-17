import { ActivityIndicator, Image, KeyboardAvoidingView, Platform, ScrollView, StyleSheet, TouchableOpacity, useWindowDimensions, View } from "react-native";
import { useState, type ReactNode } from "react";
import { Ionicons } from "@expo/vector-icons";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { Text } from "@coco/shared/components/Typography";
import { NoteButton } from "@coco/shared/components/NoteButton";
import { BorderRadius, FontSize, FontWeight, Spacing } from "@coco/shared/config/theme";
import { PRODUCT_TAGS } from "@coco/shared/core/entities/Product";
import type { Business } from "@coco/shared/core/entities";
import { useTheme } from "@coco/shared/hooks/useTheme";
import { amountLabel, isVariantOrderable } from "@coco/shared/core/productOptions";
import { formatMoney } from "./format";
import { productBlockReason } from "./productAvailability";
import { StorefrontRoundButton } from "./StorefrontHeader";
import type { CatalogProduct } from "./useBusinessCatalog";
import type { CrossSellGroup } from "./useProductDetail";
import type { ProductSelection } from "./useProductSelection";

/** Lado del botón cuadrado de StorefrontRoundButton. */
const BACK_SIZE = 36;

interface Props {
	business: Business;
	product: CatalogProduct | null;
	crossSells: CrossSellGroup[];
	loading: boolean;
	error: string | null;
	selection: ProductSelection;
	onBack: () => void;
	/** Botón «Compartir» sobre la portada. Sin esto no se muestra (vista previa). */
	onShare?: () => void;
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
	onShare,
	onOpenSuggested,
	onQuickAdd,
	added = [],
	footer,
}: Props) => {
	const { colors } = useTheme();
	const insets = useSafeAreaInsets();
	// Misma altura que los botones sobre la portada de la página del negocio (StorefrontHeader).
	const backTop = Math.max(insets.top - 30, Spacing.sm);
	// URL cuya imagen no cargó: se trata como producto sin imagen (sin hueco en blanco).
	const [failedImage, setFailedImage] = useState<string | null>(null);
	const { width } = useWindowDimensions();

	if (loading || !product) {
		return (
			<View style={[styles.centered, { backgroundColor: colors.surfaceLight }]}>
				<BackButton onPress={onBack} top={backTop} />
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
	const variant = selection.variant;
	const price = variant?.price ?? product.price;
	const step = amountLabel(product.saleUnit, product.unitStep);
	// Foto de la opción elegida (o del primer valor con foto), luego la principal y las adicionales.
	const variantImage =
		variant?.imageUrl ?? product.variants.find((v) => v.value1 === selection.values[0] && v.imageUrl)?.imageUrl;
	const images = [variantImage, product.imageUrl, ...product.extraImages].filter(
		(u, i, all): u is string => !!u && u !== failedImage && all.indexOf(u) === i,
	);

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
					{images.length > 0 ? (
						// Con varias fotos se deslizan; la llave regresa a la primera al cambiar de opción.
						<ScrollView key={images[0]} horizontal pagingEnabled showsHorizontalScrollIndicator={false}>
							{images.map((uri) => (
								<Image key={uri} source={{ uri }} style={[styles.hero, { width }]} onError={() => setFailedImage(uri)} />
							))}
						</ScrollView>
					) : (
						// Sin imagen no se reserva espacio para ella: solo la franja del botón de regresar.
						<View style={{ height: backTop + BACK_SIZE + Spacing.sm }} />
					)}
					{images.length > 1 && (
						<View style={styles.photoCount}>
							<Text style={{ color: colors.textPrimaryLight, fontSize: FontSize.xs, fontWeight: FontWeight.semibold }}>
								{images.length} fotos · desliza
							</Text>
						</View>
					)}
					<BackButton onPress={onBack} top={backTop} />
					{onShare && (
						<View style={[styles.shareBtn, { top: backTop }]}>
							<StorefrontRoundButton icon="share-social-outline" label="Compartir producto" onPress={onShare} />
						</View>
					)}
				</View>

				<View style={styles.section}>
					<Text style={[styles.title, { color: colors.textPrimaryLight }]}>{product.name}</Text>
					<View style={styles.priceRow}>
						<Text style={[styles.price, { color: colors.textPrimaryLight }]}>
							{product.priceType === "estimated" ? "Desde " : ""}
							{formatMoney(price)}
							{step ? ` / ${step}` : ""}
						</Text>
						{product.compareAtPrice != null && product.compareAtPrice > price && (
							<Text style={{ color: colors.textSecondaryLight, textDecorationLine: "line-through" }}>
								{formatMoney(product.compareAtPrice)}
							</Text>
						)}
					</View>
					{variant?.price == null &&
						product.priceTiers.map((t) => (
							<Text key={t.min} style={{ color: colors.success, fontWeight: FontWeight.semibold }}>
								Desde {step ? amountLabel(product.saleUnit, t.min * product.unitStep) : `${t.min} piezas`}:{" "}
								{formatMoney(t.price)} {step ? `/ ${step}` : "c/u"}
							</Text>
						))}
					{product.leadTimeHours != null && (
						<Text style={{ color: colors.warning, fontWeight: FontWeight.semibold }}>
							Por encargo: pídelo con {product.leadTimeHours} h de anticipación. Eliges fecha y hora al confirmar.
						</Text>
					)}
					{product.attachmentKind && (
						<Text style={{ color: colors.textSecondaryLight }}>
							{product.attachmentKind === "prescription"
								? "Requiere receta: adjuntas la foto al confirmar."
								: "Adjuntas tu archivo (PDF o imagen) al confirmar."}
						</Text>
					)}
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

				{product.variants.length > 0 &&
					product.variantNames.map((name, index) => {
						const options = [...new Set(product.variants.map((v) => (index === 0 ? v.value1 : v.value2)))].filter(
							(o): o is string => !!o,
						);
						return (
							<View key={name} style={[styles.block, { borderTopColor: colors.borderLight }]}>
								<Text style={[styles.blockTitle, { color: colors.textPrimaryLight }]}>{name}</Text>
								<View style={styles.chips}>
									{options.map((option) => {
										const on = selection.values[index] === option;
										// Tachado si no queda ninguna combinación disponible con lo ya elegido en el otro atributo.
										const other = selection.values[1 - index];
										const available = product.variants.some(
											(v) =>
												(index === 0 ? v.value1 : v.value2) === option &&
												(!other || (index === 0 ? v.value2 : v.value1) === other) &&
												isVariantOrderable(v),
										);
										return (
											<TouchableOpacity
												key={option}
												onPress={() => selection.setValue(index, option)}
												style={[styles.value, { borderColor: on ? colors.clientBg : colors.borderLight }]}
												accessibilityRole="button"
												accessibilityState={{ selected: on }}
											>
												<Text
													style={{
														color: available ? colors.textPrimaryLight : colors.textSecondaryLight,
														textDecorationLine: available ? "none" : "line-through",
														fontWeight: on ? FontWeight.bold : FontWeight.regular,
													}}
												>
													{option}
												</Text>
											</TouchableOpacity>
										);
									})}
								</View>
							</View>
						);
					})}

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
									{!!c.imageUrl && <Image source={{ uri: c.imageUrl }} style={styles.optionImage} />}
									<Text style={[styles.optionName, { color: colors.textPrimaryLight }]}>{c.name}</Text>
									{!!c.extraPrice && (
										<Text style={{ color: colors.textSecondaryLight }}>+{formatMoney(c.extraPrice)}</Text>
									)}
								</TouchableOpacity>
							);
						})}
					</View>
				))}

				{!isService && product.allowNote && (
					<View style={[styles.block, { borderTopColor: colors.borderLight }]}>
						<Text style={[styles.blockTitle, { color: colors.textPrimaryLight }]}>Instrucciones especiales</Text>
						<NoteButton
							title="Instrucciones especiales"
							placeholder="Agrega una nota"
							value={selection.note}
							onChange={selection.setNote}
							maxLength={200}
							hint="Es posible que se cobren extras."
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

/** Mismo botón que la portada de la página del negocio, flotando arriba a la izquierda. */
const BackButton = ({ onPress, top }: { onPress: () => void; top: number }) => (
	<View style={[styles.back, { top }]}>
		<StorefrontRoundButton icon="arrow-back" label="Regresar" onPress={onPress} />
	</View>
);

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
	hero: { width: "100%", height: 180 },
	back: { position: "absolute", left: Spacing.md },
	shareBtn: { position: "absolute", right: Spacing.md },
	section: { padding: Spacing.md, gap: Spacing.sm },
	title: { fontSize: FontSize.xxl, fontWeight: FontWeight.bold },
	priceRow: { flexDirection: "row", alignItems: "baseline", gap: Spacing.sm },
	price: { fontSize: FontSize.xl, fontWeight: FontWeight.bold },
	chips: { flexDirection: "row", flexWrap: "wrap", gap: Spacing.xs },
	chip: { paddingHorizontal: Spacing.sm, paddingVertical: 4, borderRadius: BorderRadius.sm },
	block: { padding: Spacing.md, gap: Spacing.sm, borderTopWidth: 2 },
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
	optionImage: { width: 48, height: 48, borderRadius: BorderRadius.sm },
	value: { minWidth: 48, alignItems: "center", paddingHorizontal: Spacing.md, paddingVertical: Spacing.sm, borderWidth: 1, borderRadius: BorderRadius.md },
	photoCount: { position: "absolute", right: Spacing.sm, bottom: Spacing.xs },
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
