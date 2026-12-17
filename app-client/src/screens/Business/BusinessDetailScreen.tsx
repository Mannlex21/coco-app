import { useCallback, useMemo, useRef, useState } from "react";
import { StorefrontStickyBar, STICKY_BAR_HEIGHT } from "@coco/shared/storefront/StorefrontStickyBar";
import { ProductGroup } from "@coco/shared/storefront/ProductGroup";
import { ProductRow } from "@coco/shared/storefront/ProductRow";
import { StorefrontHeader, StorefrontRoundButton } from "@coco/shared/storefront/StorefrontHeader";
import { buildStorefrontData, isGroup, isSmallStore } from "@coco/shared/storefront/rows";
import {
	ActivityIndicator,
	Animated,
	type NativeScrollEvent,
	type NativeSyntheticEvent,
	RefreshControl,
	SectionList,
	StyleSheet,
	TouchableOpacity,
	View,
} from "react-native";
import { Text, TextInput } from "@coco/shared/components/Typography";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { BusinessImage } from "@coco/shared/components/BusinessImage";
import { Ionicons } from "@expo/vector-icons";
import { useNavigation, useRoute } from "@react-navigation/native";
import {
	BorderRadius,
	FontSize,
	FontWeight,
	Spacing,
} from "@coco/shared/config/theme";
import type { Business } from "@coco/shared/core/entities";
import { useAppStore } from "@coco/shared/hooks/useAppStore";
import { useTheme } from "@coco/shared/hooks/useTheme";
import { useContextMenu, useDialog } from "@coco/shared/providers";
import { EmptyState } from "@coco/shared/components/EmptyState";
import { CartBar } from "@/components/CartBar";
import { useBusinessById } from "@/hooks/useBusinessDirectory";
import {
	useBusinessCatalog,
	productHasOptions,
	type CatalogProduct,
} from "@/hooks/useBusinessCatalog";
import { useFavorite } from "@/hooks/useFavorites";
import { toCartItem } from "@/utils/cartItem";
import { useAddToCart } from "@/hooks/useAddToCart";
import { shareBusiness } from "@/utils/share";
import { productBlockReason } from "@/utils/productAvailability";

/** Recorrido de scroll (px) en el que la barra fija pasa de invisible a completa, desde que el título empieza a ocultarse. */
const FADE_DISTANCE = 60;

export const BusinessDetailScreen = () => {
	const { colors } = useTheme();
	const navigation = useNavigation<any>();
	const { businessId } = useRoute<any>().params as { businessId: string };
	const { business, loading, error, refetch } = useBusinessById(businessId);

	if (!business) {
		return (
			<View
				style={[
					styles.center,
					{ backgroundColor: colors.backgroundLight },
				]}
			>
				{loading ? (
					<ActivityIndicator color={colors.clientBg} />
				) : (
					<>
						<Text style={{ color: colors.textSecondaryLight, textAlign: "center", paddingHorizontal: Spacing.lg }}>
							{error ?? "Este negocio ya no está disponible."}
						</Text>
						{error && (
							<Text
								onPress={refetch}
								accessibilityRole="button"
								style={{
									color: colors.textPrimaryLight,
									marginTop: Spacing.md,
									fontWeight: FontWeight.bold,
									borderWidth: 1,
									borderColor: colors.textSecondaryLight,
									borderRadius: 999,
									paddingVertical: Spacing.sm,
									paddingHorizontal: Spacing.lg,
								}}
							>
								Reintentar
							</Text>
						)}
					</>
				)}
				<Text
					onPress={() => navigation.goBack()}
					style={{
						color: colors.clientBg,
						marginTop: Spacing.md,
						fontWeight: FontWeight.bold,
					}}
				>
					Volver
				</Text>
			</View>
		);
	}
	return <Detail business={business} />;
};

const Detail = ({ business }: { business: Business }) => {
	const { colors } = useTheme();
	const insets = useSafeAreaInsets();
	const { showDialog } = useDialog();
	const { showContextMenu } = useContextMenu();
	const navigation = useNavigation<any>();
	const { liked, toggle: toggleLike } = useFavorite(business.id);
	const { sections, loading, error, refetch } = useBusinessCatalog(business);
	const addToCart = useAddToCart(business.id);
	const incrementItem = useAppStore((s) => s.incrementItem);
	const decrementItem = useAppStore((s) => s.decrementItem);
	const productCart = useAppStore((s) => s.cart);
	const serviceCart = useAppStore((s) => s.serviceCart);
	const cart = useMemo(() => [...productCart, ...serviceCart], [productCart, serviceCart]);
	const [tab, setTab] = useState<"product" | "service">("product");
	const [searching, setSearching] = useState(false);
	const [query, setQuery] = useState("");
	const listRef = useRef<SectionList<any>>(null);
	const titleY = useRef(0);
	const [collapsed, setCollapsed] = useState(false);
	const [activeIndex, setActiveIndex] = useState(0);
	const onTitleY = useCallback((y: number) => {
		titleY.current = y;
	}, []);
	const fade = useRef(new Animated.Value(0)).current;
	// Deja los íconos de la barra a la misma distancia de la barra de estado que los botones de la portada:
	// allí el botón (36) arranca en el inset compensado y aquí la fila de la barra (48) los centra, de ahí el -6.
	const barInset = Math.max(insets.top - 30, Spacing.sm) - 6;
	const barTotal = barInset + STICKY_BAR_HEIGHT;

	// La barra fija se desvanece de forma gradual en cuanto el título del negocio empieza a ocultarse bajo la barra de estado.
	const onScroll = (e: NativeSyntheticEvent<NativeScrollEvent>) => {
		if (titleY.current <= 0) return;
		const t = (e.nativeEvent.contentOffset.y - (titleY.current - barInset)) / FADE_DISTANCE;
		const v = Math.min(1, Math.max(0, t));
		fade.setValue(v);
		setCollapsed(v > 0.3);
	};

	// Tras tocar una categoría se fija como activa: la fila previa queda detrás de la barra pero sigue "visible" y la desplazaría una posición.
	// Se libera cuando el usuario vuelve a arrastrar la lista.
	const pinnedIndex = useRef<number | null>(null);

	// La categoría activa es la de la primera fila visible.
	const onViewable = useRef(({ viewableItems }: { viewableItems: { section?: { title: string } }[] }) => {
		if (pinnedIndex.current !== null) return;
		const first = viewableItems.find((v) => v.section)?.section;
		if (first) setActiveIndex(dataRef.current.findIndex((s) => s.title === first.title));
	}).current;

	const selectSection = (sectionIndex: number) => {
		pinnedIndex.current = sectionIndex;
		setActiveIndex(sectionIndex);
		listRef.current?.scrollToLocation({ sectionIndex, itemIndex: 0, viewOffset: barTotal, animated: true });
	};


	const blockReason = (p: CatalogProduct) => productBlockReason(business, p);

	// Con productos y servicios a la vez: dos pestañas. La búsqueda mira en ambos.
	const mixed = useMemo(() => {
		const kinds = new Set(sections.flatMap((s) => s.products.map((p) => p.kind)));
		return kinds.size > 1;
	}, [sections]);
	const kind = mixed && !searching ? tab : undefined;
	const data = useMemo(() => buildStorefrontData(sections, query, kind), [sections, query, kind]);
	const small = useMemo(
		() => isSmallStore(sections.map((s) => ({ ...s, products: s.products.filter((p) => !kind || p.kind === kind) }))),
		[sections, kind],
	);
	const dataRef = useRef(data);
	dataRef.current = data;

	const inCart = useMemo(() => {
		const counts: Record<string, number> = {};
		for (const i of cart)
			counts[i.productId] = (counts[i.productId] ?? 0) + i.quantity;
		return counts;
	}, [cart]);

	const openProduct = (p: CatalogProduct) =>
		navigation.navigate("ProductDetail", { business, productId: p.id });

	// "+" agrega al instante lo que no tiene opciones; con extras o instrucciones abre su página, y ahí se pide cada
	// variante (también con el producto ya en el carrito, el "+" abre el detalle para otra variante).
	const quickAdd = (p: CatalogProduct) =>
		productHasOptions(p) ? openProduct(p) : addToCart(toCartItem(p));

	// Solo los productos sin opciones tienen stepper: "+" suma a su única línea y "−" le quita una.
	const stepUp = (p: CatalogProduct) => incrementItem(toCartItem(p).lineId);
	const stepDown = (p: CatalogProduct) => {
		const line = [...cart].reverse().find((c) => c.productId === p.id);
		if (line) decrementItem(line.lineId);
	};

	const closeSearch = () => {
		setSearching(false);
		setQuery("");
	};

	const share = () => shareBusiness(business);

	const openMenu = () =>
		showContextMenu(business.name, [
			{
				label: liked ? "Quitar de Me gusta" : "Me gusta",
				icon: (
					<Ionicons
						name={liked ? "heart" : "heart-outline"}
						size={22}
						color={colors.clientBg}
					/>
				),
				onPress: toggleLike,
			},
			{
				label: "Buscar en la tienda",
				icon: (
					<Ionicons
						name="search-outline"
						size={22}
						color={colors.clientBg}
					/>
				),
				onPress: () => setSearching(true),
			},
			{
				label: "Información de la tienda",
				icon: (
					<Ionicons
						name="information-circle-outline"
						size={22}
						color={colors.clientBg}
					/>
				),
				onPress: () =>
					navigation.navigate("BusinessInfo", {
						businessId: business.id,
					}),
			},
		]);

	const header = (
		<StorefrontHeader
			business={business}
			topInset={insets.top}
			onTitleY={onTitleY}
			left={<StorefrontRoundButton icon="arrow-back" label="Volver" onPress={() => navigation.goBack()} />}
			right={
				<>
					<StorefrontRoundButton icon="share-social-outline" label="Compartir tienda" onPress={share} />
					<StorefrontRoundButton icon="search-outline" label="Buscar en la tienda" onPress={() => setSearching(true)} />
					<StorefrontRoundButton
						icon={liked ? "heart" : "heart-outline"}
						label={liked ? "Quitar de Me gusta" : "Me gusta"}
						onPress={toggleLike}
						tint={liked ? "error" : undefined}
					/>
					<StorefrontRoundButton icon="ellipsis-horizontal" label="Más opciones" onPress={openMenu} />
				</>
			}
		/>
	);

	return (
		<View
			style={[
				styles.container,
				{ backgroundColor: colors.backgroundLight },
			]}
		>
			{searching && (
				<View
					style={[
						styles.searchBar,
						{
							backgroundColor: colors.surfaceLight,
							borderColor: colors.borderLight,
						},
					]}
				>
					<TouchableOpacity
						onPress={closeSearch}
						hitSlop={10}
						accessibilityLabel="Cerrar búsqueda"
					>
						<Ionicons
							name="arrow-back"
							size={22}
							color={colors.textPrimaryLight}
						/>
					</TouchableOpacity>
					<TextInput
						autoFocus
						value={query}
						onChangeText={setQuery}
						placeholder={`Buscar en ${business.name}`}
						placeholderTextColor={colors.textSecondaryLight}
						style={[
							styles.searchInput,
							{
								color: colors.textPrimaryLight,
								backgroundColor: colors.inputBg,
							},
						]}
						returnKeyType="search"
					/>
					{!!query && (
						<TouchableOpacity
							onPress={() => setQuery("")}
							hitSlop={10}
						>
							<Ionicons
								name="close-circle"
								size={20}
								color={colors.textSecondaryLight}
							/>
						</TouchableOpacity>
					)}
				</View>
			)}
			{!searching && (
				<StorefrontStickyBar
					name={business.name}
					topInset={barInset}
					opacity={fade}
					interactive={collapsed}
					titles={small ? [] : data.map((s) => s.title)}
					activeIndex={activeIndex}
					onSelect={selectSection}
					onBack={() => navigation.goBack()}
					onSearch={() => setSearching(true)}
				/>
			)}
			<SectionList
				ref={listRef}
				sections={data}
				keyExtractor={(p) => p.id}
				keyboardShouldPersistTaps="handled"
				onScroll={onScroll}
				onScrollBeginDrag={() => (pinnedIndex.current = null)}
				scrollEventThrottle={16}
				onViewableItemsChanged={onViewable}
				onScrollToIndexFailed={(info) => {
					// El destino aún no se ha dibujado: se acerca por la altura media y se reintenta.
					listRef.current?.getScrollResponder()?.scrollTo({ y: info.averageItemLength * info.index, animated: false });
					setTimeout(() => listRef.current?.scrollToLocation({ sectionIndex: activeIndex, itemIndex: 0, viewOffset: barTotal, animated: true }), 100);
				}}
				ListHeaderComponent={
					searching ? undefined : (
						<View>
							{header}
							{mixed && (
								<View style={styles.tabs}>
									{(["product", "service"] as const).map((t) => (
										<TouchableOpacity
											key={t}
											onPress={() => {
												setTab(t);
												setActiveIndex(0);
											}}
											style={[styles.tab, { backgroundColor: tab === t ? colors.clientBg : colors.inputBg }]}
											accessibilityRole="tab"
											accessibilityState={{ selected: tab === t }}
										>
											<Text style={{ color: tab === t ? colors.textOnPrimary : colors.textPrimaryLight, fontWeight: FontWeight.semibold }}>
												{t === "product" ? "Productos" : "Servicios"}
											</Text>
										</TouchableOpacity>
									))}
								</View>
							)}
						</View>
					)
				}
				stickySectionHeadersEnabled={false}
				refreshControl={
					<RefreshControl
						refreshing={loading}
						onRefresh={refetch}
						colors={[colors.clientBg]}
						tintColor={colors.clientBg}
					/>
				}
				renderSectionHeader={({ section }) => (
					<Text
						style={[
							styles.sectionTitle,
							{
								color: colors.textPrimaryLight,
								backgroundColor: colors.backgroundLight,
							},
						]}
					>
						{section.title}
					</Text>
				)}
				renderItem={({ item }) => {
					if (isGroup(item)) {
						return (
							<ProductGroup
								group={item}
								blockReason={blockReason}
								inCart={inCart}
								onOpen={openProduct}
								onAdd={quickAdd}
								onStepUp={stepUp}
								onStepDown={stepDown}
							/>
						);
					}
					return (
						<ProductRow
							product={item}
							blocked={blockReason(item)}
							quantity={inCart[item.id] ?? 0}
							onOpen={() => openProduct(item)}
							onAdd={() => quickAdd(item)}
							onStepUp={() => stepUp(item)}
							onStepDown={() => stepDown(item)}
						/>
					);
				}}
				ListEmptyComponent={
					loading ? undefined : (
						<EmptyState
							isFiltering={!!query}
							colors={colors}
							title={
								error
									? "Algo salió mal"
									: query
										? "Sin resultados"
										: "Sin productos por ahora"
							}
							description={
								error ??
								"Este negocio aún no tiene catálogo disponible."
							}
							onRetry={error ? refetch : undefined}
						/>
					)
				}
				contentContainerStyle={{ paddingBottom: Spacing.xl }}
			/>
			<CartBar />
		</View>
	);
};

const styles = StyleSheet.create({
	container: { flex: 1 },
	center: { flex: 1, alignItems: "center", justifyContent: "center" },
	searchBar: {
		flexDirection: "row",
		alignItems: "center",
		gap: Spacing.sm,
		paddingHorizontal: Spacing.md,
		paddingVertical: Spacing.sm,
		borderBottomWidth: StyleSheet.hairlineWidth,
	},
	searchInput: {
		flex: 1,
		height: 40,
		borderRadius: BorderRadius.md,
		paddingHorizontal: Spacing.md,
		fontSize: FontSize.md,
	},
	tabs: { flexDirection: "row", gap: Spacing.sm, paddingHorizontal: Spacing.lg, paddingTop: Spacing.sm },
	tab: { flex: 1, alignItems: "center", paddingVertical: Spacing.sm, borderRadius: BorderRadius.md },
	sectionTitle: {
		fontSize: FontSize.lg,
		fontWeight: FontWeight.bold,
		paddingHorizontal: Spacing.lg,
		paddingTop: Spacing.md,
		paddingBottom: Spacing.xs,
	},
});
