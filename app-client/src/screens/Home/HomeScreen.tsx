import { Chip } from "@coco/shared/components/Chip";
import { plain } from "@coco/shared/utils/text";
import { useBootPending } from "@coco/shared/hooks/useBootPending";
import { useBusinessCardView } from "@coco/shared/hooks/useBusinessCardView";
import { useIsTablet } from "@coco/shared/hooks/useIsTablet";
import { BusinessCard } from "@coco/shared/storefront/BusinessCard";
import { NotificationBell, TabHeader } from "@coco/shared/components";
import { useTabBarClearance } from "@coco/shared/hooks/useTabBarClearance";
import React, { useMemo, useState } from "react";
import {
	ActivityIndicator,
	FlatList,
	RefreshControl,
	ScrollView,
	StyleSheet,
	TouchableOpacity,
	View,
	useWindowDimensions,
	Keyboard,
} from "react-native";
import { Text } from "@coco/shared/components/Typography";
import { Ionicons } from "@expo/vector-icons";
import { useNavigation } from "@react-navigation/native";
import { BorderRadius, FontSize, FontWeight, Spacing } from "@coco/shared/config/theme";
import type { Business } from "@coco/shared/core/entities";
import { useCatalogs } from "@coco/shared/hooks/supabase/useCatalogs";
import { usePlatformSettings, shippingBadge, useDeliveryFeeHints } from "@coco/shared/hooks/supabase/usePlatformSettings";
import { useAppStore } from "@coco/shared/hooks/useAppStore";
import { useTheme } from "@coco/shared/hooks/useTheme";
import { EmptyState } from "@coco/shared/components/EmptyState";
import { SearchInput } from "@coco/shared/components/SearchInput";
import { CartBar } from "@/components/CartBar";
import { AddressSheet } from "@/components/AddressSheet";
import { FilterSheet } from "@/components/FilterSheet";
import { selectCurrentAddress, useAddressStore } from "@coco/shared/hooks/useAddresses";
import { useFirstLoad } from "@coco/shared/hooks/useLoaderGate";
import { useBusinessDirectory, useBusinessSearch } from "@/hooks/useBusinessDirectory";
import { useFavorite, useFavoritesStore } from "@/hooks/useFavorites";

type FilterId = "open" | "favorites" | "freeDelivery" | "pickup" | "booking" | "atHome" | "rated";

// Negocios de productos y de servicios van en la misma lista; «Con citas» y «A domicilio» los separan.
const FILTERS: { id: FilterId; label: string }[] = [
	{ id: "open", label: "Abierto ahora" },
	{ id: "favorites", label: "Me gusta" },
	{ id: "freeDelivery", label: "Envío gratis" },
	{ id: "pickup", label: "Recoger" },
	{ id: "booking", label: "Con citas" },
	{ id: "atHome", label: "A domicilio" },
	{ id: "rated", label: "4+ ★" },
];

const matchesFilter = (b: Business, f: FilterId, liked: Set<string>) => {
	switch (f) {
		case "open":
			return b.isOpen;
		case "favorites":
			return liked.has(b.id);
		case "freeDelivery":
			return b.fulfillmentModes.includes("delivery") && b.freeShippingMin !== undefined;
		case "pickup":
			return b.fulfillmentModes.includes("pickup");
		case "rated":
			return (b.rating ?? 0) >= 4;
		case "booking":
			return b.fulfillmentModes.includes("service");
		case "atHome":
			// Te lo llevan o van contigo.
			return b.fulfillmentModes.includes("delivery") || (b.fulfillmentModes.includes("service") && b.servicePlaces.includes("at_client"));
	}
};

/** Tarjeta de Inicio: la compartida más el «Me gusta» del cliente. */
const HomeCard = (props: Omit<React.ComponentProps<typeof BusinessCard>, "liked" | "onToggleLike">) => {
	const { liked, toggle } = useFavorite(props.business.id);
	return <BusinessCard {...props} liked={liked} onToggleLike={toggle} />;
};

export const HomeScreen = () => {
	const { colors } = useTheme();
	const tabClearance = useTabBarClearance();
	const navigation = useNavigation<any>();
	const user = useAppStore((s) => s.user);
	const address = useAddressStore(selectCurrentAddress);
	const likedIds = useFavoritesStore((s) => s.ids);
	const { categoryGroups, categoryLabel } = useCatalogs();
	const deliverySettings = usePlatformSettings("delivery_");
	const { businesses, loading, error, refetch } = useBusinessDirectory();
	const feeHints = useDeliveryFeeHints(businesses.map((b) => b.id));
	// Primera carga tras entrar: el loader de Coco cubre Inicio hasta que llegan los negocios (sin que se acomoden a la vista).
	const firstLoad = useFirstLoad(loading);
	useBootPending(firstLoad);

	const [category, setCategory] = useState<string | null>(null);
	const [filters, setFilters] = useState<FilterId[]>([]);
	const [search, setSearch] = useState("");
	const [addressOpen, setAddressOpen] = useState(false);
	const [filtersOpen, setFiltersOpen] = useState(false);

	const firstName = user?.name?.split(" ")[0];
	const liked = useMemo(() => new Set(likedIds), [likedIds]);

	// Los giros salen de la base (los administra el admin): solo los que tienen negocios, en su orden.
	const categories = useMemo(() => {
		const present = new Set(businesses.map((b) => b.category));
		const ordered = categoryGroups().flatMap((g) => g.categories.map((c) => c.id));
		return [...ordered.filter((id) => present.has(id)), ...[...present].filter((id) => !ordered.includes(id))];
	}, [businesses, categoryGroups]);

	// Coincide el nombre del negocio, su giro o algo de su catálogo (esto último lo busca la base).
	const { matches, rank, searching } = useBusinessSearch(search);
	const term = plain(search);
	const visible = businesses.filter(
		(b) =>
			(!category || b.category === category) &&
			(!term || plain(b.name).includes(term) || plain(categoryLabel(b.category)).includes(term) || rank.has(b.id)) &&
			filters.every((f) => matchesFilter(b, f, liked)),
	);
	// Con búsqueda, primero los más parecidos a lo escrito (los que aún no responde la base, al final).
	if (term) visible.sort((a, b) => (rank.get(a.id) ?? 1e9) - (rank.get(b.id) ?? 1e9));

	const toggleFilter = (f: FilterId) => setFilters((prev) => (prev.includes(f) ? prev.filter((x) => x !== f) : [...prev, f]));

	// Fijo bajo la dirección: solo la lista de negocios se desplaza.
	const header = (
		<View style={styles.fixed}>
			<SearchInput value={search} onChangeText={setSearch} onClear={() => setSearch("")} colors={colors} placeholder="Buscar negocios, productos o servicios" />
			<View style={styles.rowWithFilter}>
				<TouchableOpacity onPress={() => setFiltersOpen(true)} hitSlop={8} style={styles.filterBtn} accessibilityLabel="Filtros">
					<Ionicons name="options-outline" size={22} color={colors.textPrimaryLight} />
					{filters.length > 0 && (
						<View style={[styles.filterBadge, { backgroundColor: colors.clientBg }]}>
							<Text style={{ color: colors.textOnPrimary, fontSize: 10, fontWeight: FontWeight.bold }}>{filters.length}</Text>
						</View>
					)}
				</TouchableOpacity>
				<ScrollView horizontal showsHorizontalScrollIndicator={false} style={{ flex: 1 }} contentContainerStyle={styles.row}>
					{[null, ...categories].map((id) => {
						const active = id === category;
						return (
							<Chip
								key={id ?? "all"}
								label={id ? categoryLabel(id) : "Todos"}
								active={active}
								activeColor={colors.textPrimaryLight}
								onPress={() => setCategory(id)}
							/>
						);
					})}
				</ScrollView>
			</View>
		</View>
	);

	const [view, setView] = useBusinessCardView();
	const isTablet = useIsTablet();
	const { width } = useWindowDimensions();
	// Columnas según la vista; en tablet caben más cuanto más ancha es la pantalla.
	const columns = !isTablet
		? 1
		: view === "list" ? 2
			: Math.max(2, Math.min(4, Math.floor(width / 320)));
	// Ancho fijo por celda: así la última fila incompleta no se estira.
	const cellWidth = (width - Spacing.lg * 2 - Spacing.md * (columns - 1)) / columns;

	const renderItem = ({ item }: { item: Business }) => (
		<View style={columns > 1 ? { width: cellWidth } : undefined}>
			<HomeCard
				view={view}
				business={item}
				categoryName={matches.has(item.id) ? `Tiene: ${matches.get(item.id)}` : categoryLabel(item.category)}
				shipping={item.fulfillmentModes.includes("delivery") ? shippingBadge(item, feeHints[item.id], deliverySettings) : null}
				onPress={() => navigation.navigate("BusinessDetail", { businessId: item.id })}
			/>
		</View>
	);

	return (
		<View
			style={[styles.container, { backgroundColor: colors.backgroundLight }]}
			// Un toque que ningún hijo toma cierra el teclado del buscador.
			onStartShouldSetResponder={() => true}
			onResponderRelease={Keyboard.dismiss}
		>
			<TabHeader
				label={firstName ? `¡Hola, ${firstName}!` : "¡Hola!"}
				title={address ? address.name : "Agregar dirección"}
				// Sin dirección guardada no hay nada que elegir: va directo al formulario.
				onTitlePress={() => (address ? setAddressOpen(true) : navigation.navigate("AddressForm", {}))}
				right={<NotificationBell />}
			/>

			{header}

			<FlatList
				key={`${view}-${columns}`}
				numColumns={columns}
				columnWrapperStyle={columns > 1 ? styles.columnRow : undefined}
				data={visible}
				keyExtractor={(b) => b.id}
				renderItem={renderItem}
				contentContainerStyle={[styles.list, { paddingBottom: tabClearance }]}
				keyboardShouldPersistTaps="handled"
				keyboardDismissMode="on-drag"
				refreshControl={
					<RefreshControl refreshing={loading} onRefresh={refetch} colors={[colors.clientBg]} tintColor={colors.clientBg} />
				}
				// Mientras la base responde la búsqueda la lista puede quedar en blanco: se avisa que sigue buscando.
				ListHeaderComponent={searching ? <ActivityIndicator style={styles.searching} color={colors.clientBg} /> : undefined}
				ListEmptyComponent={
					loading || searching ? undefined : (
						<EmptyState
							isFiltering={!!search || !!category || filters.length > 0}
							colors={colors}
							title={error ? "Algo salió mal" : search || category || filters.length > 0 ? "Sin resultados" : undefined}
							description={
								error ??
								(search || category || filters.length > 0
									? "No encontramos negocios con esa búsqueda. Prueba con otra palabra o quita los filtros."
									: "Todavía no hay negocios disponibles aquí.")
							}
							onRetry={error ? refetch : undefined}
						/>
					)
				}
			/>
			<AddressSheet visible={addressOpen} onClose={() => setAddressOpen(false)} />
			<FilterSheet
				visible={filtersOpen}
				onClose={() => setFiltersOpen(false)}
				options={FILTERS}
				selected={filters}
				onToggle={(id) => toggleFilter(id as FilterId)}
				onClear={() => setFilters([])}
				view={view}
				onViewChange={setView}
			/>
			{/* Carrito flotante: solo en Inicio y Pedidos. */}
			<CartBar variant="floating" />
		</View>
	);
};

const styles = StyleSheet.create({
	searching: { paddingVertical: Spacing.lg },
	columnRow: { gap: Spacing.md },
	container: { flex: 1 },
	top: { flexDirection: "row", alignItems: "center", gap: Spacing.md, paddingHorizontal: Spacing.lg, paddingTop: Spacing.md },
	address: { flexDirection: "row", alignItems: "center", gap: 4, alignSelf: "flex-start", maxWidth: "100%" },
	addressText: { fontSize: FontSize.lg, fontWeight: FontWeight.bold, flexShrink: 1 },
	bell: { width: 44, height: 44, borderRadius: BorderRadius.md, alignItems: "center", justifyContent: "center" },
	bellBadge: { position: "absolute", top: -2, right: -2, minWidth: 18, height: 18, borderRadius: 9, paddingHorizontal: 4, alignItems: "center", justifyContent: "center" },
	bellBadgeText: { fontSize: 11, fontWeight: FontWeight.bold },
	list: { padding: Spacing.lg, paddingTop: Spacing.sm, gap: Spacing.md, flexGrow: 1, },
	fixed: { gap: Spacing.sm, paddingHorizontal: Spacing.lg, paddingTop: Spacing.sm, paddingBottom: Spacing.sm },
	row: { gap: Spacing.sm, alignItems: "center" },
	rowWithFilter: { flexDirection: "row", alignItems: "center", gap: Spacing.sm },
	filterBtn: { padding: Spacing.xs },
	filterBadge: {
		position: "absolute",
		top: -2,
		right: -2,
		minWidth: 16,
		height: 16,
		borderRadius: 8,
		alignItems: "center",
		justifyContent: "center",
		paddingHorizontal: 3,
	},
});
