import { useMemo, useState } from "react";
import { ActivityIndicator, RefreshControl, ScrollView, SectionList, StyleSheet, TouchableOpacity, View } from "react-native";
import { GatedModal } from "@coco/shared/components/GatedModal";
import { Ionicons } from "@expo/vector-icons";
import { useWindowInsets } from "@coco/shared/components/BottomInset";
import { SafeAreaProvider } from "react-native-safe-area-context";
import { Text } from "@coco/shared/components/Typography";
import { AnimatedModal } from "@coco/shared/components/AnimatedModal";
import { EmptyState } from "@coco/shared/components/EmptyState";
import { SegmentedChoice } from "@coco/shared/components/SegmentedChoice";
import { BorderRadius, FontSize, FontWeight, Spacing } from "@coco/shared/config/theme";
import type { Business } from "@coco/shared/core/entities";
import { useTheme } from "@coco/shared/hooks/useTheme";
import { useIsTablet } from "@coco/shared/hooks/useIsTablet";
import { useCatalogs } from "@coco/shared/hooks/supabase/useCatalogs";
import { shippingBadge, useDeliveryFeeHints, usePlatformSettings } from "@coco/shared/hooks/supabase/usePlatformSettings";
import { BUSINESS_CARD_VIEWS, BusinessCard, type BusinessCardView } from "@coco/shared/storefront/BusinessCard";
import { ProductGroup } from "@coco/shared/storefront/ProductGroup";
import { ProductRow } from "@coco/shared/storefront/ProductRow";
import { productBlockReason } from "@coco/shared/storefront/productAvailability";
import { buildStorefrontData, isGroup } from "@coco/shared/storefront/rows";
import { StorefrontHeader } from "@coco/shared/storefront/StorefrontHeader";
import { useBusinessCatalog, type CatalogProduct } from "@coco/shared/storefront/useBusinessCatalog";
import { ProductPreview } from "./ProductPreview";

interface Props {
	visible: boolean;
	business: Business;
	onClose: () => void;
}

// Aviso según el estado del negocio: lo que el cliente ve depende de que la plataforma lo haya aprobado.
const VISIBILITY_NOTE: Record<string, string> = {
	pending_approval: "Tu negocio sigue en revisión: los clientes aún no lo ven.",
	inactive: "Tu negocio está desactivado: los clientes no lo ven.",
	suspended: "Tu negocio está suspendido: los clientes no lo ven.",
};

type PreviewKind = "home" | "store";

// Las mismas pestañas que ve el cliente cuando la tienda tiene de los dos.
const KIND_TABS = [
	{ value: "product" as const, label: "Productos", icon: "bag-outline" as const },
	{ value: "service" as const, label: "Servicios", icon: "calendar-outline" as const },
];

const PREVIEW_KINDS = [
	{ kind: "home" as const, label: "En Inicio", hint: "Tu tarjeta en la lista", icon: "home-outline" as const },
	{ kind: "store" as const, label: "Tu negocio", hint: "Portada y menú completo", icon: "storefront-outline" as const },
];

/**
 * Vista previa de solo lectura de lo que ve el cliente en app-clientes (mismos componentes,
 * `@coco/shared/storefront`). Primero se elige cuál: la tarjeta del Inicio (en la misma hoja inferior) o la
 * ficha del negocio con su catálogo (pantalla completa), sin carrito ni pedidos.
 */
export const BusinessPreviewModal = ({ visible, business, onClose }: Props) => {
	const { colors } = useTheme();
	const [kind, setKind] = useState<PreviewKind | null>(null);
	const close = () => {
		setKind(null);
		onClose();
	};
	const fullScreen = visible && kind === "store";

	return (
		<>
			<AnimatedModal visible={visible && kind !== "store"} onRequestClose={close} variant="sheet">
				<View style={[styles.sheet, { backgroundColor: colors.surfaceLight }]}>
					{kind === "home" ? (
						<HomePreview business={business} onClose={close} />
					) : (
						<>
							<Text style={[styles.barTitle, { color: colors.textPrimaryLight }]}>¿Qué vista previa quieres ver?</Text>
							<View style={styles.choices}>
								{PREVIEW_KINDS.map((c) => (
									<TouchableOpacity
										key={c.kind}
										onPress={() => setKind(c.kind)}
										activeOpacity={0.7}
										accessibilityRole="button"
										style={[styles.choice, { borderColor: colors.borderLight, backgroundColor: colors.backgroundLight }]}
									>
										<Ionicons name={c.icon} size={26} color={colors.businessBg} />
										<Text style={[styles.choiceLabel, { color: colors.textPrimaryLight }]}>{c.label}</Text>
										<Text style={[styles.choiceHint, { color: colors.textSecondaryLight }]}>{c.hint}</Text>
									</TouchableOpacity>
								))}
							</View>
						</>
					)}
				</View>
			</AnimatedModal>

			<GatedModal visible={fullScreen} animationType="slide" onRequestClose={close} statusBarTranslucent navigationBarTranslucent>
				{/* El catálogo se pide solo al abrir: no cuesta nada mientras la vista previa está cerrada. */}
				{/* Otra ventana: sus márgenes (barra de navegación) se miden aquí dentro. */}
				{fullScreen && (
					<SafeAreaProvider>
						<Preview business={business} onClose={close} />
					</SafeAreaProvider>
				)}
			</GatedModal>
		</>
	);
};

// La vista previa muestra el negocio como si estuviera abierto aunque ahora esté cerrado: se ve el menú completo.
const useAsOpen = (business: Business) => useMemo(() => ({ ...business, isOpen: true }), [business]);

/** La tarjeta del Inicio del cliente, en las dos formas en que puede verla. */
const HomePreview = ({ business: real, onClose }: { business: Business; onClose: () => void }) => {
	const { colors } = useTheme();
	const business = useAsOpen(real);
	const [cardView, setCardView] = useState<BusinessCardView>("list");
	const { categoryLabel } = useCatalogs();
	const deliverySettings = usePlatformSettings("delivery_");
	const feeHints = useDeliveryFeeHints([real.id]);
	const note = VISIBILITY_NOTE[business.status];

	return (
		<>
			<View style={styles.sheetHeader}>
				<Text style={[styles.barTitle, styles.barTexts, { color: colors.textPrimaryLight }]}>Así apareces en Inicio</Text>
				<TouchableOpacity onPress={onClose} hitSlop={10} accessibilityRole="button" accessibilityLabel="Cerrar vista previa">
					<Ionicons name="close" size={26} color={colors.textPrimaryLight} />
				</TouchableOpacity>
			</View>
			{!!note && <Text style={{ color: colors.textSecondaryLight, fontSize: FontSize.sm }}>{note}</Text>}
			<ScrollView style={styles.sheetBody} contentContainerStyle={styles.homeCard}>
				<SegmentedChoice value={cardView} options={BUSINESS_CARD_VIEWS} onChange={setCardView} />
				<BusinessCard
					view={cardView}
					business={business}
					categoryName={categoryLabel(business.category)}
					shipping={business.fulfillmentModes.includes("delivery") ? shippingBadge(business, feeHints[business.id], deliverySettings) : null}
				/>
			</ScrollView>
		</>
	);
};

const Preview = ({ business: real, onClose }: { business: Business; onClose: () => void }) => {
	const { colors } = useTheme();
	const insets = useWindowInsets();
	const business = useAsOpen(real);
	const { sections, loading, error, refetch } = useBusinessCatalog(real);
	// Pila de productos abiertos: un recomendado se abre encima y «atrás» regresa al anterior.
	const [stack, setStack] = useState<string[]>([]);
	const open = (p: CatalogProduct) => setStack((prev) => [...prev, p.id]);
	const openedId = stack[stack.length - 1];

	const listColumns = useIsTablet() ? 2 : 1;
	const [tab, setTab] = useState<"product" | "service">("product");
	const mixed = new Set(sections.flatMap((s) => s.products.map((p) => p.kind))).size > 1;
	const kind = mixed ? tab : undefined;
	const data = useMemo(() => buildStorefrontData(sections, "", kind, listColumns), [sections, kind, listColumns]);
	const blockReason = (p: CatalogProduct) => productBlockReason(business, p);
	const note = VISIBILITY_NOTE[business.status];

	return (
		<View style={[styles.container, { backgroundColor: colors.backgroundLight }]}>
			<View style={[styles.bar, { paddingTop: insets.top + Spacing.sm, backgroundColor: colors.surfaceLight, borderBottomColor: colors.borderLight }]}>
				<View style={styles.barTexts}>
					<Text style={[styles.barTitle, { color: colors.textPrimaryLight }]}>Vista previa</Text>
					<Text style={{ color: colors.textSecondaryLight, fontSize: FontSize.sm }} numberOfLines={2}>
						{note ?? "Así ven tu negocio los clientes. Solo lectura: no se agrega nada al carrito."}
					</Text>
				</View>
				<TouchableOpacity onPress={onClose} hitSlop={10} accessibilityRole="button" accessibilityLabel="Cerrar vista previa">
					<Ionicons name="close" size={26} color={colors.textPrimaryLight} />
				</TouchableOpacity>
			</View>

			<SectionList
				sections={data}
				keyExtractor={(p) => p.id}
				stickySectionHeadersEnabled={false}
				ListHeaderComponent={
					<>
						<StorefrontHeader business={business} topInset={0} />
						{mixed && (
							<View style={styles.kindRow}>
								<SegmentedChoice value={tab} options={KIND_TABS} onChange={setTab} />
							</View>
						)}
					</>
				}
				refreshControl={
					<RefreshControl refreshing={loading && sections.length > 0} onRefresh={refetch} colors={[colors.businessBg]} tintColor={colors.businessBg} />
				}
				renderSectionHeader={({ section }) => (
					<Text style={[styles.sectionTitle, { color: colors.textPrimaryLight, backgroundColor: colors.backgroundLight }]}>
						{section.title}
					</Text>
				)}
				renderItem={({ item }) =>
					isGroup(item) ? (
						<ProductGroup group={item} blockReason={blockReason} onOpen={open} />
					) : (
						<ProductRow product={item} blocked={blockReason(item)} onOpen={() => open(item)} />
					)
				}
				ListEmptyComponent={
					loading ? (
						<View style={styles.loading}>
							<ActivityIndicator color={colors.businessBg} />
						</View>
					) : (
						<EmptyState
							isFiltering={false}
							colors={colors}
							title={error ? "Algo salió mal" : "Sin productos por ahora"}
							description={error ?? "Los clientes verán tu catálogo cuando tengas secciones activas con productos disponibles."}
							onRetry={error ? refetch : undefined}
						/>
					)
				}
				contentContainerStyle={{ paddingBottom: insets.bottom + Spacing.xl }}
			/>

			{!!openedId && (
				<ProductPreview
					key={openedId}
					business={business}
					productId={openedId}
					onBack={() => setStack((prev) => prev.slice(0, -1))}
					onOpen={open}
				/>
			)}
		</View>
	);
};

const styles = StyleSheet.create({
	container: { flex: 1 },
	kindRow: { paddingHorizontal: Spacing.lg, paddingTop: Spacing.sm },
	bar: {
		flexDirection: "row",
		alignItems: "center",
		gap: Spacing.md,
		paddingHorizontal: Spacing.lg,
		paddingBottom: Spacing.sm,
		borderBottomWidth: StyleSheet.hairlineWidth,
	},
	barTexts: { flex: 1 },
	barTitle: { fontSize: FontSize.lg, fontWeight: FontWeight.bold },
	sectionTitle: {
		fontSize: FontSize.lg,
		fontWeight: FontWeight.bold,
		paddingHorizontal: Spacing.lg,
		paddingTop: Spacing.md,
		paddingBottom: Spacing.xs,
	},
	loading: { paddingVertical: Spacing.xl },
	sheet: { flexShrink: 1, borderTopLeftRadius: BorderRadius.xl, borderTopRightRadius: BorderRadius.xl, padding: Spacing.lg, gap: Spacing.sm },
	sheetHeader: { flexDirection: "row", alignItems: "center", gap: Spacing.md },
	sheetBody: { flexGrow: 0, flexShrink: 1 },
	choices: { flexDirection: "row", gap: Spacing.sm },
	choice: { flex: 1, alignItems: "center", gap: Spacing.xs, padding: Spacing.md, borderWidth: 1, borderRadius: BorderRadius.md },
	choiceLabel: { fontSize: FontSize.md, fontWeight: FontWeight.semibold },
	choiceHint: { fontSize: FontSize.xs, textAlign: "center" },
	homeCard: { gap: Spacing.md, width: "100%", maxWidth: 460, alignSelf: "center" },
});
