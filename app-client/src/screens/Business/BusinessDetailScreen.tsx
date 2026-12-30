import { lineUnits } from "@coco/shared/core/productOptions";
import { SearchInput } from "@coco/shared/components/SearchInput";
import { useCallback, useMemo, useRef, useState } from "react";
import {
	PINNED_ROW_HEIGHT,
	STICKY_BAR_HEIGHT,
	SectionTabs,
	StorefrontStickyBar,
	TABS_ROW_HEIGHT,
} from "@coco/shared/storefront/StorefrontStickyBar";
import { SegmentedChoice } from "@coco/shared/components/SegmentedChoice";
import { SAVE_BUTTON_MAX_WIDTH } from "@coco/shared/components/FloatingSaveButton";
import { ProductGroup } from "@coco/shared/storefront/ProductGroup";
import { ProductRow } from "@coco/shared/storefront/ProductRow";
import { StorefrontHeader, StorefrontRoundButton } from "@coco/shared/storefront/StorefrontHeader";
import { buildStorefrontData, isGroup, isSmallStore } from "@coco/shared/storefront/rows";
import {
	ActivityIndicator,
	Animated,
	RefreshControl,
	SectionList,
	StyleSheet,
	TouchableOpacity,
	useWindowDimensions,
	View,
} from "react-native";
import Reanimated, { useAnimatedScrollHandler, useAnimatedStyle, useSharedValue } from "react-native-reanimated";
import { scheduleOnRN } from "react-native-worklets";
import { Text } from "@coco/shared/components/Typography";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { BusinessImage } from "@coco/shared/components/BusinessImage";
import { Ionicons } from "@expo/vector-icons";
import { useFocusEffect, useNavigation, useRoute } from "@react-navigation/native";
import { StampCard } from "@coco/shared/components/StampCard";
import { useStampCards } from "@coco/shared/hooks/supabase/useStampCards";
import { StampCardButton } from "@/components/StampCardButton";
import {
	BorderRadius,
	FontSize,
	FontWeight,
	Spacing,
} from "@coco/shared/config/theme";
import type { Business } from "@coco/shared/core/entities";
import { useAppStore } from "@coco/shared/hooks/useAppStore";
import { useTheme } from "@coco/shared/hooks/useTheme";
import { useIsTablet, useIsWide } from "@coco/shared/hooks/useIsTablet";
import { PAGE, PageColumn } from "@coco/shared/components/WideLayout";
import { OrderPanel, PANEL_WIDTH } from "@/components/OrderPanel";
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

const KIND_TABS = [
	{ value: "product" as const, label: "Productos", icon: "bag-outline" as const },
	{ value: "service" as const, label: "Servicios", icon: "calendar-outline" as const },
];

// La lista avisa del scroll en el hilo de la interfaz: lo que sigue al dedo no espera a JavaScript.
const ScrollSectionList = Reanimated.createAnimatedComponent(SectionList) as unknown as typeof SectionList;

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
	return <Detail business={business} onRefresh={refetch} />;
};

const Detail = ({ business, onRefresh }: { business: Business; onRefresh: () => void }) => {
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
	// Con productos y servicios a la vez: dos pestañas. La búsqueda mira en ambos.
	const mixed = useMemo(() => {
		const kinds = new Set(sections.flatMap((s) => s.products.map((p) => p.kind)));
		return kinds.size > 1;
	}, [sections]);
	// Deja los íconos de la barra a la misma distancia de la barra de estado que los botones de la portada:
	// allí el botón (36) arranca en el inset compensado y aquí la fila de la barra (48) los centra, de ahí el -6.
	const barInset = Math.max(insets.top - 30, Spacing.sm) - 6;
	// El selector Productos / Servicios es uno solo: acompaña a la lista y se detiene bajo el nombre; las categorías llegan después.
	const kindTabsY = useRef(0);
	const listTopY = useRef(0);
	const lastY = useRef(0);
	const scrollY = useSharedValue(0);
	const kindTop = useSharedValue(-1);
	const listTop = useSharedValue(-1);
	const [sectionsStuck, setSectionsStuck] = useState(false);
	/** Borde inferior de la fila del nombre, donde se fija el selector. */
	const titleBottom = barInset + STICKY_BAR_HEIGHT - TABS_ROW_HEIGHT;
	// Con selector, las categorías esperan a que el primer título pase detrás de él: así nunca se fijan antes que los botones.
	const sectionsAt = titleBottom + (mixed ? PINNED_ROW_HEIGHT - TABS_ROW_HEIGHT : 0);

	// La barra fija se desvanece de forma gradual en cuanto el título del negocio empieza a ocultarse bajo la barra de estado.
	const onScrolled = (y: number) => {
		// Aquí solo se decide lo que puede llegar un instante tarde; lo que se ve moverse va en los estilos animados.
		lastY.current = y;
		if (titleY.current <= 0) return;
		const t = (y - (titleY.current - barInset)) / FADE_DISTANCE;
		const v = Math.min(1, Math.max(0, t));
		fade.setValue(v);
		setCollapsed(v > 0.3);
		setSectionsStuck(listTopY.current > 0 && y >= listTopY.current - sectionsAt);
	};
	const tabsStyle = useAnimatedStyle(() => ({
		opacity: listTop.value > 0 && scrollY.value >= listTop.value - sectionsAt ? 1 : 0,
	}));
	const onScroll = useAnimatedScrollHandler((e) => {
		scrollY.value = e.contentOffset.y;
		scheduleOnRN(onScrolled, e.contentOffset.y);
	});
	// El selector de la lista (el que rebota con el fondo al llegar al tope) es el visible hasta poco antes de fijarse;
	// solo entonces entra el de encima, que sigue al scroll y se detiene bajo el nombre.
	const kindStyle = useAnimatedStyle(() => ({
		opacity: kindTop.value >= 0 && scrollY.value >= kindTop.value - titleBottom - 24 ? 1 : 0,
		transform: [{ translateY: Math.max(titleBottom, kindTop.value - scrollY.value) }],
	}));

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

	const kind = mixed && !searching ? tab : undefined;
	// El carrito que acompaña a lo que se está viendo; en una tienda de un solo tipo, el de ese tipo.
	const viewKind = searching ? undefined : mixed ? tab : sections.find((s) => s.products.length > 0)?.products[0].kind;
	const isTablet = useIsTablet();
	const { cards: stampCards, reload: reloadStamps } = useStampCards(business?.id ?? null);
	const stampCard = stampCards?.[0];
	// Al volver de un pedido la tarjeta puede haber cambiado.
	useFocusEffect(
		useCallback(() => {
			reloadStamps();
		}, [reloadStamps]),
	);
	const listColumns = isTablet ? 2 : 1;
	// Pantalla ancha: el pedido va en un panel a la derecha de los productos, y la cuadrícula cuenta sin él.
	const wide = useIsWide();
	const { width } = useWindowDimensions();
	const panel = wide && !searching;
	const gridColumns = panel ? Math.floor((Math.min(width, PAGE.full) - PANEL_WIDTH - Spacing.lg) / 170) : undefined;
	const beside = panel && styles.beside;
	const data = useMemo(() => buildStorefrontData(sections, query, kind, listColumns), [sections, query, kind, listColumns]);
	const small = useMemo(
		() => isSmallStore(sections.map((s) => ({ ...s, products: s.products.filter((p) => !kind || p.kind === kind) }))),
		[sections, kind],
	);
	const dataRef = useRef(data);
	dataRef.current = data;
	const barTotal = barInset + STICKY_BAR_HEIGHT + (mixed ? PINNED_ROW_HEIGHT : 0);
	// El panel acompaña a la lista y se detiene bajo la barra fija, como el selector.
	const panelStyle = useAnimatedStyle(() => ({
		opacity: listTop.value > 0 ? 1 : 0,
		transform: [{ translateY: Math.max(barTotal, listTop.value - scrollY.value) }],
	}));

	// Con el selector ya fijo, la otra lista empieza desde arriba sin soltarlo.
	const selectKind = (next: "product" | "service") => {
		setTab(next);
		setActiveIndex(0);
		pinnedIndex.current = null;
		const stuckAt = Math.ceil(kindTabsY.current - titleBottom);
		if (lastY.current > stuckAt) listRef.current?.getScrollResponder()?.scrollTo({ y: stuckAt, animated: false });
	};

	const kindChoice = (
		<View style={isTablet && styles.kindTablet}>
			<SegmentedChoice value={tab} options={KIND_TABS} onChange={selectKind} />
		</View>
	);

	const inCart = useMemo(() => {
		const counts: Record<string, number> = {};
		for (const i of cart)
			counts[i.productId] = (counts[i.productId] ?? 0) + lineUnits(i.quantity, !!i.sale);
		return counts;
	}, [cart]);

	const openProduct = (p: CatalogProduct) =>
		navigation.navigate("ProductDetail", { business, businessId: business.id, productId: p.id });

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
						color={colors.textPrimaryLight}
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
			topInset={wide ? 0 : insets.top}
			onTitleY={onTitleY}
			layout={wide ? "wide" : isTablet ? "tablet" : undefined}
			left={<StorefrontRoundButton icon="arrow-back" label="Volver" onPress={() => navigation.goBack()} />}
			right={
				<>
					<StorefrontRoundButton icon="share-social-outline" label="Compartir tienda" onPress={share} />
					<StorefrontRoundButton icon="search-outline" label="Buscar en la tienda" onPress={() => setSearching(true)} />
					<StorefrontRoundButton
						icon={liked ? "heart" : "heart-outline"}
						label={liked ? "Quitar de Me gusta" : "Me gusta"}
						onPress={toggleLike}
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
			<PageColumn max={PAGE.full}>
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
						<View style={{ flex: 1 }}>
							<SearchInput
								autoFocus
								value={query}
								onChangeText={setQuery}
								onClear={() => setQuery("")}
								placeholder={`Buscar en ${business.name}`}
								colors={colors}
							/>
						</View>
				</View>
			)}
			{!searching && (
				<StorefrontStickyBar
					name={business.name}
					topInset={barInset}
					opacity={fade}
					interactive={collapsed}
					titles={small ? [] : data.map((s) => s.title)}
					tabsHidden={!sectionsStuck}
					tabsStyle={tabsStyle}
					gap={mixed}
					activeIndex={activeIndex}
					onSelect={selectSection}
					onBack={() => navigation.goBack()}
					action={{ icon: "search-outline", label: "Buscar en la tienda", onPress: () => setSearching(true) }}
				/>
			)}
			<ScrollSectionList
				ref={listRef}
				sections={data}
				keyExtractor={(p) => p.id}
				keyboardShouldPersistTaps="handled"
				onScroll={onScroll as never}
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
						<View
							onLayout={(e) => {
								listTopY.current = e.nativeEvent.layout.height;
								listTop.value = e.nativeEvent.layout.height;
							}}
						>
							{header}
							{/* En pantalla ancha va en el panel del pedido. */}
							{stampCard && !wide && <StampCardButton card={stampCard} />}
							{isTablet && !small && data.length > 1 && (
								<View style={[styles.inlineTabs, { borderColor: colors.borderLight }]}>
									<SectionTabs titles={data.map((s) => s.title)} activeIndex={activeIndex} onSelect={selectSection} />
								</View>
							)}
							{/* Guarda el sitio del selector, que se dibuja encima de la lista. */}
							{mixed && (
								<View
									onLayout={(e) => {
										kindTabsY.current = e.nativeEvent.layout.y;
										kindTop.value = e.nativeEvent.layout.y;
									}}
									style={[styles.kindSpace, { backgroundColor: colors.backgroundLight }]}
								>
									{kindChoice}
								</View>
							)}
						</View>
					)
				}
				stickySectionHeadersEnabled={false}
				refreshControl={
					<RefreshControl
						refreshing={loading}
						onRefresh={() => {
							onRefresh();
							refetch();
						}}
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
							beside,
						]}
					>
						{section.title}
					</Text>
				)}
				renderItem={({ item }) => {
					if (isGroup(item)) {
						return (
							<View style={beside}>
								<ProductGroup
									group={item}
									columns={gridColumns}
									blockReason={blockReason}
									inCart={inCart}
									onOpen={openProduct}
									onAdd={quickAdd}
									onStepUp={stepUp}
									onStepDown={stepDown}
								/>
							</View>
						);
					}
					return (
						<View style={beside}>
							<ProductRow
								product={item}
								blocked={blockReason(item)}
								quantity={inCart[item.id] ?? 0}
								onOpen={() => openProduct(item)}
								onAdd={() => quickAdd(item)}
								onStepUp={() => stepUp(item)}
								onStepDown={() => stepDown(item)}
							/>
						</View>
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
			{mixed && !searching && (
				<Reanimated.View style={[styles.kindRow, { backgroundColor: colors.backgroundLight }, kindStyle]}>
					{kindChoice}
				</Reanimated.View>
			)}
			{panel && (
				<Reanimated.View style={[styles.panel, panelStyle]}>
					{stampCard && (
						<View style={[styles.stampPanel, { backgroundColor: colors.surfaceLight, borderColor: colors.borderLight }]}>
							<StampCard card={stampCard} />
						</View>
					)}
					<OrderPanel businessId={business.id} minOrder={business.minOrder} kind={viewKind} />
				</Reanimated.View>
			)}
			</PageColumn>
			{!wide && <CartBar kind={isTablet ? viewKind : undefined} />}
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
	kindSpace: { height: PINNED_ROW_HEIGHT, justifyContent: "center", paddingHorizontal: Spacing.lg, paddingBottom: Spacing.sm },
	// Por debajo de la barra fija (zIndex 10), que le deja el hueco.
	kindRow: { position: "absolute", top: 0, left: 0, right: 0, height: PINNED_ROW_HEIGHT, justifyContent: "center", paddingHorizontal: Spacing.lg, paddingBottom: Spacing.sm, zIndex: 9 },
	inlineTabs: { marginHorizontal: Spacing.lg - Spacing.md, borderBottomWidth: StyleSheet.hairlineWidth },
	beside: { paddingRight: PANEL_WIDTH },
	panel: { position: "absolute", top: 0, right: Spacing.lg, width: PANEL_WIDTH - Spacing.lg, paddingTop: Spacing.md, zIndex: 8 },
	stampPanel: { borderWidth: 1, borderRadius: BorderRadius.lg, padding: Spacing.sm + Spacing.xs, marginBottom: Spacing.sm },
	// En tablet va centrado, largo pero sin estirarse de lado a lado.
	kindTablet: { width: "100%", maxWidth: SAVE_BUTTON_MAX_WIDTH, alignSelf: "center" },
	sectionTitle: {
		fontSize: FontSize.lg,
		fontWeight: FontWeight.bold,
		paddingHorizontal: Spacing.lg,
		paddingTop: Spacing.md,
		paddingBottom: Spacing.xs,
	},
});
