import { useGridColumns } from "@coco/shared/hooks/useGridColumns";
import { ProductTile } from "./components/ProductTile";
import { useMemo, useState } from "react";
import {
	ActivityIndicator,
	Image,
	RefreshControl,
	FlatList,
	SectionList,
	Share,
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
import { PRODUCT_TAGS } from "@coco/shared/core/entities/Product";
import type { Business } from "@coco/shared/core/entities";
import { useAppStore, type CartItem } from "@coco/shared/hooks/useAppStore";
import { useCatalogs } from "@coco/shared/hooks/supabase/useCatalogs";
import {
	usePlatformSettings,
	shippingSummary,
} from "@coco/shared/hooks/supabase/usePlatformSettings";
import { useTheme } from "@coco/shared/hooks/useTheme";
import { useContextMenu, useDialog } from "@coco/shared/providers";
import { EmptyState } from "@coco/shared/components/EmptyState";
import { FULFILLMENT_LABELS } from "@coco/shared/constants";
import { CartBar } from "@/components/CartBar";
import { useBusinessById } from "@/hooks/useBusinessDirectory";
import {
	isOrderable,
	useBusinessCatalog,
	type CatalogProduct,
} from "@/hooks/useBusinessCatalog";
import { useFavorite } from "@/hooks/useFavorites";
import { toCartItem } from "@/utils/cartItem";
import { formatMoney } from "@/utils/orderUi";
import { useAddToCart } from "@/hooks/useAddToCart";
import { productBlockReason } from "@/utils/productAvailability";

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
	const { categoryLabel } = useCatalogs();
	const deliverySettings = usePlatformSettings("delivery_");
	const { sections, loading, error, refetch } = useBusinessCatalog(business);
	const addToCart = useAddToCart(business.id);
	const incrementItem = useAppStore((s) => s.incrementItem);
	const decrementItem = useAppStore((s) => s.decrementItem);
	const cart = useAppStore((s) => s.cart);
	const [searching, setSearching] = useState(false);
	const [query, setQuery] = useState("");

	const modes = business.fulfillmentModes;
	const sellsProducts =
		modes.includes("delivery") || modes.includes("pickup");
	const sellsServices = modes.includes("service");

	const blockReason = (p: CatalogProduct) => productBlockReason(business, p);

	const data = useMemo(() => {
		const term = query.trim().toLowerCase();
		return sections
			.map((s) => {
				const products = term
					? s.products.filter((p) =>
							`${p.name} ${p.description}`
								.toLowerCase()
								.includes(term),
						)
					: s.products;
				const layout: "list" | "grid" | "carousel" =
					s.visualizationType !== "grid" ? "list" : s.scrollDirection === "horizontal" ? "carousel" : "grid";
				// Cuadrícula y carrusel: un solo renglón de la lista contiene todos los productos de la sección.
				const rows: ListRow[] = layout === "list" ? products : products.length > 0 ? [{ id: `group-${s.id}`, layout, products }] : [];
				return { title: s.name, data: rows };
			})
			.filter((s) => s.data.length > 0);
	}, [sections, query]);

	const inCart = useMemo(() => {
		const counts: Record<string, number> = {};
		for (const i of cart)
			counts[i.productId] = (counts[i.productId] ?? 0) + i.quantity;
		return counts;
	}, [cart]);

	const openProduct = (p: CatalogProduct) =>
		navigation.navigate("ProductDetail", { business, productId: p.id });

	// "+" agrega al instante lo que no tiene opciones; con opciones abre su página para elegirlas.
	const quickAdd = (p: CatalogProduct) =>
		p.groups.length > 0 ? openProduct(p) : addToCart(toCartItem(p));

	// Con el producto ya en el carrito: "+" suma una pieza (con opciones abre su página para elegirlas) y "−" quita una
	// de la última variante agregada, sin tener que entrar al carrito.
	const stepUp = (p: CatalogProduct) =>
		p.groups.length > 0
			? openProduct(p)
			: incrementItem(toCartItem(p).lineId);
	const stepDown = (p: CatalogProduct) => {
		const line = [...cart].reverse().find((c) => c.productId === p.id);
		if (line) decrementItem(line.lineId);
	};

	const closeSearch = () => {
		setSearching(false);
		setQuery("");
	};

	const share = () =>
		Share.share({
			message: `Mira ${business.name} en Coco 🥥\n${business.address}`,
		}).catch((err) => console.error("Error al compartir:", err));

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
				label: "Compartir",
				icon: (
					<Ionicons
						name="share-outline"
						size={22}
						color={colors.clientBg}
					/>
				),
				onPress: share,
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
		<View>
			<View
				style={[
					styles.cover,
					{
						backgroundColor: colors.clientBg,
						height: 108 + insets.top,
					},
				]}
			>
				<BusinessImage
					kind="cover"
					uri={business.coverUrl}
					style={StyleSheet.absoluteFill}
				/>
				<View
					style={[
						styles.coverBar,
						{ paddingTop: Math.max(insets.top - 30, Spacing.sm) },
					]}
				>
					<RoundButton
						icon="arrow-back"
						label="Volver"
						onPress={() => navigation.goBack()}
					/>
					<View style={styles.coverActions}>
						<RoundButton
							icon="search-outline"
							label="Buscar en la tienda"
							onPress={() => setSearching(true)}
						/>
						<RoundButton
							icon={liked ? "heart" : "heart-outline"}
							label={liked ? "Quitar de Me gusta" : "Me gusta"}
							onPress={toggleLike}
							tint={liked ? "error" : undefined}
						/>
						<RoundButton
							icon="ellipsis-horizontal"
							label="Más opciones"
							onPress={openMenu}
						/>
					</View>
				</View>
			</View>
			<View style={styles.info}>
				{/* Foto de perfil: sobresale de la portada. */}
				<View
					style={[
						styles.avatar,
						{
							borderColor: colors.backgroundLight,
							backgroundColor: colors.backgroundLight,
						},
					]}
				>
					<BusinessImage
						kind="logo"
						uri={business.logoUrl}
						style={StyleSheet.absoluteFill}
					/>
				</View>
				<Text style={[styles.name, { color: colors.textPrimaryLight }]}>
					{business.name}
				</Text>
				<Text style={{ color: colors.textSecondaryLight }}>
					{categoryLabel(business.category)}
				</Text>
				{!!business.description && (
					<Text
						style={{
							color: colors.textSecondaryLight,
							marginTop: Spacing.xs,
						}}
					>
						{business.description}
					</Text>
				)}
				<View style={styles.chips}>
					<Chip
						text={business.isOpen ? "Abierto" : "Cerrado"}
						fg={business.isOpen ? colors.success : colors.error}
						bg={
							business.isOpen
								? colors.successLight
								: colors.errorLight
						}
					/>
					{modes.map((m) => (
						<Chip
							key={m}
							text={FULFILLMENT_LABELS[m]}
							fg={colors.clientBg}
							bg={colors.clientLight}
						/>
					))}
					{modes.includes("delivery") && (
						<Chip
							text={shippingSummary(business, deliverySettings)}
							fg={colors.textPrimaryLight}
							bg={colors.inputBg}
						/>
					)}
					{business.minOrder > 0 && (
						<Chip
							text={`Mínimo ${formatMoney(business.minOrder)}`}
							fg={colors.textPrimaryLight}
							bg={colors.inputBg}
						/>
					)}
					{sellsProducts && (
						<Chip
							text={`${business.prepTimeMinutes} min de preparación`}
							fg={colors.textPrimaryLight}
							bg={colors.inputBg}
						/>
					)}
					{sellsServices && business.depositRequired && business.depositAmount > 0 && (
						<Chip
							text={`Apartado hasta ${formatMoney(business.depositAmount)}`}
							fg={colors.textPrimaryLight}
							bg={colors.inputBg}
						/>
					)}
				</View>
				{!business.isOpen && sellsProducts && (
					<Text
						style={{
							color: colors.warning,
							marginTop: Spacing.sm,
							fontSize: FontSize.sm,
						}}
					>
						Por ahora está cerrado: puedes ver el menú, pero no
						hacer pedidos.
					</Text>
				)}
			</View>
		</View>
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
			<SectionList
				sections={data}
				keyExtractor={(p) => p.id}
				keyboardShouldPersistTaps="handled"
				ListHeaderComponent={searching ? undefined : header}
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
					const blocked = blockReason(item);
					const meta = [
						item.kind === "service" && item.durationMinutes
							? `${item.durationMinutes} min`
							: null,
						item.priceType === "estimated" ? "Precio aproximado" : null,
						item.calories ? `${item.calories} kcal` : null,
						...item.tags.map(
							(t) => PRODUCT_TAGS.find((x) => x.value === t)?.label,
						),
					]
						.filter(Boolean)
						.join(" · ");
					return (
						<TouchableOpacity
							style={[
								styles.row,
								{
									borderColor: colors.borderLight,
									opacity: blocked ? 0.55 : 1,
								},
							]}
							onPress={() => openProduct(item)}
							activeOpacity={0.7}
						>
							<View style={{ flex: 1, gap: 2 }}>
								<Text
									style={[
										styles.pname,
										{ color: colors.textPrimaryLight },
									]}
									numberOfLines={2}
								>
									{item.name}
								</Text>
								<View style={styles.priceRow}>
									<Text
										style={[
											styles.price,
											{ color: colors.textPrimaryLight },
										]}
									>
										{item.priceType === "estimated"
											? "Desde "
											: ""}
										{formatMoney(item.price)}
									</Text>
									{item.compareAtPrice != null &&
										item.compareAtPrice > item.price && (
											<Text
												style={{
													color: colors.textSecondaryLight,
													textDecorationLine:
														"line-through",
													fontSize: FontSize.sm,
												}}
											>
												{formatMoney(
													item.compareAtPrice,
												)}
											</Text>
										)}
								</View>
								{!!item.description && (
									<Text
										style={{
											color: colors.textSecondaryLight,
											fontSize: FontSize.sm,
										}}
										numberOfLines={2}
									>
										{item.description}
									</Text>
								)}
								{!!meta && (
									<Text
										style={{
											color: colors.textSecondaryLight,
											fontSize: FontSize.xs,
										}}
									>
										{meta}
									</Text>
								)}
								{blocked && (
									<Text
										style={{
											color: colors.error,
											fontSize: FontSize.xs,
											fontWeight: FontWeight.semibold,
										}}
									>
										{blocked}
									</Text>
								)}
							</View>
							{/* Con imagen: bloque de ancho fijo estirado al alto de la fila; sin imagen: solo el botón, centrado. */}
							<View style={item.imageUrl ? styles.mediaImage : styles.mediaPlain}>
								{!!item.imageUrl && (
									<Image
										source={{ uri: item.imageUrl }}
										style={styles.thumb}
									/>
								)}
								{!blocked &&
									(inCart[item.id] ? (
										<View
											style={[
												styles.stepper,
												item.imageUrl
													? styles.plusOnImage
													: null,
												{
													backgroundColor:
														colors.clientBg,
												},
											]}
										>
											<TouchableOpacity
												onPress={() => stepDown(item)}
												hitSlop={6}
												style={styles.stepBtn}
												accessibilityLabel={`Quitar uno de ${item.name}`}
											>
												<Ionicons
													name="remove"
													size={20}
													color={colors.textOnPrimary}
												/>
											</TouchableOpacity>
											<Text
												style={[
													styles.stepQty,
													{
														color: colors.textOnPrimary,
													},
												]}
											>
												{inCart[item.id]}
											</Text>
											<TouchableOpacity
												onPress={() => stepUp(item)}
												hitSlop={6}
												style={styles.stepBtn}
												accessibilityLabel={`Agregar otro ${item.name}`}
											>
												<Ionicons
													name="add"
													size={20}
													color={colors.textOnPrimary}
												/>
											</TouchableOpacity>
										</View>
									) : (
										<TouchableOpacity
											onPress={() => quickAdd(item)}
											style={[
												styles.plus,
												item.imageUrl
													? styles.plusOnImage
													: null,
												{
													backgroundColor:
														colors.surfaceLight,
													borderColor:
														colors.borderLight,
												},
											]}
											hitSlop={8}
											accessibilityLabel={`Agregar ${item.name}`}
										>
											<Ionicons
												name="add"
												size={22}
												color={colors.textPrimaryLight}
											/>
										</TouchableOpacity>
									))}
							</View>
						</TouchableOpacity>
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

type ProductGroupRow = { id: string; layout: "grid" | "carousel"; products: CatalogProduct[] };
type ListRow = CatalogProduct | ProductGroupRow;
const isGroup = (r: ListRow): r is ProductGroupRow => "layout" in r;

const CAROUSEL_TILE_WIDTH = 170;

/** Productos de una sección en cuadrícula (varias filas) o en carrusel (una fila que se desliza). */
const ProductGroup = ({
	group,
	blockReason,
	inCart,
	onOpen,
	onAdd,
	onStepUp,
	onStepDown,
}: {
	group: ProductGroupRow;
	blockReason: (p: CatalogProduct) => string | null;
	inCart: Record<string, number>;
	onOpen: (p: CatalogProduct) => void;
	onAdd: (p: CatalogProduct) => void;
	onStepUp: (p: CatalogProduct) => void;
	onStepDown: (p: CatalogProduct) => void;
}) => {
	const columns = useGridColumns(2);
	const tile = (p: CatalogProduct) => (
		<ProductTile
			product={p}
			blocked={blockReason(p)}
			quantity={inCart[p.id] ?? 0}
			onOpen={() => onOpen(p)}
			onAdd={() => onAdd(p)}
			onStepUp={() => onStepUp(p)}
			onStepDown={() => onStepDown(p)}
		/>
	);

	if (group.layout === "carousel") {
		return (
			<FlatList
				horizontal
				data={group.products}
				keyExtractor={(p) => p.id}
				showsHorizontalScrollIndicator={false}
				contentContainerStyle={styles.carousel}
				renderItem={({ item }) => <View style={styles.carouselTile}>{tile(item)}</View>}
			/>
		);
	}
	return (
		<View style={styles.gridWrap}>
			{group.products.map((p) => (
				<View key={p.id} style={[styles.gridCell, { width: `${100 / columns}%` }]}>
					{tile(p)}
				</View>
			))}
		</View>
	);
};

const RoundButton = ({
	icon,
	label,
	onPress,
	tint = "textOnPrimary",
}: {
	icon: React.ComponentProps<typeof Ionicons>["name"];
	label: string;
	onPress: () => void;
	/** Clave de la paleta del ícono. */
	tint?: "textOnPrimary" | "error";
}) => {
	const { colors } = useTheme();
	return (
		<TouchableOpacity
			onPress={onPress}
			style={[styles.round, { backgroundColor: colors.scrim }]}
			hitSlop={6}
			accessibilityLabel={label}
		>
			<Ionicons name={icon} size={20} color={colors[tint]} />
		</TouchableOpacity>
	);
};

const Chip = ({ text, fg, bg }: { text: string; fg: string; bg: string }) => (
	<View style={[styles.chip, { backgroundColor: bg }]}>
		<Text
			style={{
				color: fg,
				fontSize: FontSize.xs,
				fontWeight: FontWeight.semibold,
			}}
		>
			{text}
		</Text>
	</View>
);

const styles = StyleSheet.create({
	container: { flex: 1 },
	center: { flex: 1, alignItems: "center", justifyContent: "center" },
	cover: { height: 140, justifyContent: "flex-start", overflow: "hidden" },
	coverBar: {
		flexDirection: "row",
		justifyContent: "space-between",
		padding: Spacing.md,
	},
	coverActions: { flexDirection: "row", gap: Spacing.sm },
	round: {
		width: 36,
		height: 36,
		borderRadius: BorderRadius.md,
		alignItems: "center",
		justifyContent: "center",
	},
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
	carousel: { paddingHorizontal: Spacing.lg, gap: Spacing.md, paddingVertical: Spacing.sm },
	carouselTile: { width: CAROUSEL_TILE_WIDTH },
	gridWrap: { flexDirection: "row", flexWrap: "wrap", paddingHorizontal: Spacing.lg - Spacing.xs, paddingVertical: Spacing.sm },
	gridCell: { padding: Spacing.xs },
	mediaImage: { width: 96, minHeight: 96 },
	mediaPlain: { justifyContent: "center" },
	plus: {
		width: 34,
		height: 34,
		borderRadius: BorderRadius.md,
		borderWidth: 1,
		alignItems: "center",
		justifyContent: "center",
	},
	plusOnImage: { position: "absolute", right: -6, bottom: -6 },
	stepper: {
		flexDirection: "row",
		alignItems: "center",
		height: 34,
		borderRadius: BorderRadius.md,
	},
	stepBtn: {
		width: 30,
		height: 34,
		alignItems: "center",
		justifyContent: "center",
	},
	stepQty: { minWidth: 18, textAlign: "center", fontWeight: FontWeight.bold },
	info: { padding: Spacing.lg, gap: 2 },
	avatar: {
		width: 80,
		height: 80,
		borderRadius: BorderRadius.xl,
		borderWidth: 4,
		overflow: "hidden",
		// Sombra para que se separe de la portada (sobre todo cuando ambas son las imágenes por defecto).
		elevation: 4,
		shadowColor: "#000",
		shadowOpacity: 0.18,
		shadowRadius: 6,
		shadowOffset: { width: 0, height: 2 },
		marginTop: -(Spacing.lg + 40),
		marginBottom: Spacing.sm,
	},
	name: { fontSize: FontSize.xl, fontWeight: FontWeight.bold },
	chips: {
		flexDirection: "row",
		flexWrap: "wrap",
		gap: Spacing.xs,
		marginTop: Spacing.sm,
	},
	chip: {
		paddingHorizontal: Spacing.sm,
		paddingVertical: 3,
		borderRadius: BorderRadius.md,
	},
	sectionTitle: {
		fontSize: FontSize.lg,
		fontWeight: FontWeight.bold,
		paddingHorizontal: Spacing.lg,
		paddingTop: Spacing.md,
		paddingBottom: Spacing.xs,
	},
	row: {
		flexDirection: "row",
		gap: Spacing.md,
		marginHorizontal: Spacing.lg,
		paddingVertical: Spacing.md,
		borderBottomWidth: StyleSheet.hairlineWidth,
	},
	pname: { fontSize: FontSize.md, fontWeight: FontWeight.bold },
	priceRow: { flexDirection: "row", gap: Spacing.sm, alignItems: "center" },
	price: { fontSize: FontSize.md, fontWeight: FontWeight.semibold },
	thumb: { position: "absolute", top: 0, right: 0, bottom: 0, left: 0, borderRadius: BorderRadius.md },
});
