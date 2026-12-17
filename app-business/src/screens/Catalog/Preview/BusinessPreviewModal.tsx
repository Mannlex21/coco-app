import { useMemo, useState } from "react";
import { ActivityIndicator, Modal, RefreshControl, SectionList, StyleSheet, TouchableOpacity, View } from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { SafeAreaProvider, useSafeAreaInsets } from "react-native-safe-area-context";
import { Text } from "@coco/shared/components/Typography";
import { EmptyState } from "@coco/shared/components/EmptyState";
import { SegmentedChoice } from "@coco/shared/components/SegmentedChoice";
import { FontSize, FontWeight, Spacing } from "@coco/shared/config/theme";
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

/**
 * Vista previa a pantalla completa: la ficha del negocio y su catálogo tal como los ve el cliente en
 * app-clientes (mismos componentes, `@coco/shared/storefront`), solo lectura: sin carrito ni pedidos.
 */
export const BusinessPreviewModal = ({ visible, business, onClose }: Props) => {
	return (
		<Modal visible={visible} animationType="slide" onRequestClose={onClose} statusBarTranslucent navigationBarTranslucent>
			{/* El catálogo se pide solo al abrir: no cuesta nada mientras la vista previa está cerrada. */}
			{/* Otra ventana: sus márgenes (barra de navegación) se miden aquí dentro. */}
			{visible && (
				<SafeAreaProvider>
					<Preview business={business} onClose={onClose} />
				</SafeAreaProvider>
			)}
		</Modal>
	);
};

const Preview = ({ business: real, onClose }: { business: Business; onClose: () => void }) => {
	const { colors } = useTheme();
	const insets = useSafeAreaInsets();
	// La vista previa muestra el negocio como si estuviera abierto aunque ahora esté cerrado: se ve el menú completo.
	const business = useMemo(() => ({ ...real, isOpen: true }), [real]);
	const { sections, loading, error, refetch } = useBusinessCatalog(real);
	// Pila de productos abiertos: un recomendado se abre encima y «atrás» regresa al anterior.
	const [stack, setStack] = useState<string[]>([]);
	const open = (p: CatalogProduct) => setStack((prev) => [...prev, p.id]);
	const openedId = stack[stack.length - 1];

	// La tarjeta del Inicio del cliente, en las dos formas en que puede verla.
	const [cardView, setCardView] = useState<BusinessCardView>("list");
	const { categoryLabel } = useCatalogs();
	const deliverySettings = usePlatformSettings("delivery_");
	const feeHints = useDeliveryFeeHints([real.id]);
	const homeCard = (
		<View style={styles.homeCard}>
			<SegmentedChoice label="Así apareces en Inicio" value={cardView} options={BUSINESS_CARD_VIEWS} onChange={setCardView} />
			<BusinessCard
				view={cardView}
				business={business}
				categoryName={categoryLabel(business.category)}
				shipping={business.fulfillmentModes.includes("delivery") ? shippingBadge(business, feeHints[business.id], deliverySettings) : null}
			/>
		</View>
	);

	const listColumns = useIsTablet() ? 2 : 1;
	const data = useMemo(() => buildStorefrontData(sections, "", undefined, listColumns), [sections, listColumns]);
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
						{homeCard}
						<StorefrontHeader business={business} topInset={0} />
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
	homeCard: { paddingHorizontal: Spacing.lg, paddingBottom: Spacing.md, gap: Spacing.md, width: "100%", maxWidth: 460, alignSelf: "center" },
});
