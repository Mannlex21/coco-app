import { useGridColumns } from "@coco/shared/hooks/useGridColumns";
import { NotificationBell, TabHeader } from "@coco/shared/components";
import { useTabBarClearance } from "@coco/shared/hooks/useTabBarClearance";
import React, { useMemo, useState } from "react";
import {
	FlatList,
	Image,
	RefreshControl,
	ScrollView,
	StyleSheet,
	TouchableOpacity,
	View,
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
import { BusinessImage } from "@coco/shared/components/BusinessImage";
import { selectCurrentAddress, useAddressStore } from "@coco/shared/hooks/useAddresses";
import { CocoLoader } from "@coco/shared/components/CocoLoader";
import { useFirstLoad } from "@coco/shared/hooks/useLoaderGate";
import { useBusinessDirectory } from "@/hooks/useBusinessDirectory";
import { useFavorite, useFavoritesStore } from "@/hooks/useFavorites";
import { ErrandPanel } from "./ErrandPanel";

type Mode = "food" | "services" | "errands";
type FilterId = "open" | "favorites" | "freeDelivery" | "pickup" | "rated" | "atHome";

const MODES: { id: Mode; label: string; icon: React.ComponentProps<typeof Ionicons>["name"] }[] = [
	{ id: "food", label: "Comida y tiendas", icon: "fast-food-outline" },
	{ id: "services", label: "Servicios", icon: "calendar-outline" },
	{ id: "errands", label: "Mandados", icon: "bicycle-outline" },
];

const FILTERS: Record<Exclude<Mode, "errands">, { id: FilterId; label: string }[]> = {
	food: [
		{ id: "open", label: "Abierto ahora" },
		{ id: "favorites", label: "Me gusta" },
		{ id: "freeDelivery", label: "Envío gratis" },
		{ id: "pickup", label: "Recoger" },
		{ id: "rated", label: "4+ ★" },
	],
	services: [
		{ id: "open", label: "Abierto ahora" },
		{ id: "favorites", label: "Me gusta" },
		{ id: "atHome", label: "A domicilio" },
		{ id: "rated", label: "4+ ★" },
	],
};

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
		case "atHome":
			return b.servicePlaces.includes("at_client");
	}
};

/** Tarjeta de un negocio: "Me gusta" y estrellas arriba a la derecha; abierto/cerrado y envío abajo. */
const BusinessCard = ({
	business,
	categoryName,
	shipping,
	onPress,
}: {
	business: Business;
	categoryName: string;
	shipping: { label: string; hint?: string; free: boolean; unavailable?: boolean } | null;
	onPress: () => void;
}) => {
	const { colors } = useTheme();
	const { liked, toggle } = useFavorite(business.id);
	return (
		<TouchableOpacity
			activeOpacity={0.85}
			onPress={onPress}
			style={[styles.card, { backgroundColor: colors.surfaceLight, borderColor: colors.borderLight }]}
		>
			<BusinessImage kind="logo" uri={business.logoUrl} style={styles.logo} />
			<View style={styles.cardBody}>
				<View style={styles.nameRow}>
					<Text style={[styles.name, { color: colors.textPrimaryLight }]} numberOfLines={1}>
						{business.name}
					</Text>
					<View style={styles.likeRow}>
						{!!business.rating && (
							<View style={styles.rating}>
								<Ionicons name="star" size={14} color={colors.warning} />
								<Text style={{ color: colors.textPrimaryLight, fontSize: FontSize.sm, fontWeight: FontWeight.semibold }}>
									{business.rating.toFixed(1)}
								</Text>
							</View>
						)}
						<TouchableOpacity
							onPress={toggle}
							hitSlop={10}
							accessibilityLabel={liked ? "Quitar Me gusta" : "Me gusta"}
						>
							<Ionicons name={liked ? "heart" : "heart-outline"} size={22} color={liked ? colors.error : colors.textSecondaryLight} />
						</TouchableOpacity>
					</View>
				</View>
				<Text style={[styles.meta, { color: colors.textSecondaryLight }]} numberOfLines={1}>
					{categoryName}
				</Text>
				<View style={styles.footer}>
					<View style={styles.status}>
						<View style={[styles.dot, { backgroundColor: business.isOpen ? colors.success : colors.error }]} />
						<Text style={[styles.statusText, { color: business.isOpen ? colors.success : colors.error }]}>
							{business.isOpen ? "Abierto" : "Cerrado"}
						</Text>
					</View>
					{shipping && (
						<View style={styles.shipping}>
							<Text style={{ color: shipping.free ? colors.success : colors.textPrimaryLight, fontSize: FontSize.md, fontWeight: FontWeight.bold }}>
								{shipping.label}
							</Text>
							{!!shipping.hint && <Text style={{ color: colors.textSecondaryLight, fontSize: FontSize.xs }}>{shipping.hint}</Text>}
						</View>
					)}
				</View>
			</View>
		</TouchableOpacity>
	);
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

	const [mode, setMode] = useState<Mode>("food");
	const [category, setCategory] = useState<string | null>(null);
	const [filters, setFilters] = useState<FilterId[]>([]);
	const [search, setSearch] = useState("");
	const [addressOpen, setAddressOpen] = useState(false);
	const [filtersOpen, setFiltersOpen] = useState(false);

	const firstName = user?.name?.split(" ")[0];
	const liked = useMemo(() => new Set(likedIds), [likedIds]);

	const inMode = useMemo(
		() =>
			mode === "errands"
				? []
				: businesses.filter((b) =>
						mode === "services"
							? b.fulfillmentModes.includes("service")
							: b.fulfillmentModes.includes("delivery") || b.fulfillmentModes.includes("pickup"),
					),
		[businesses, mode],
	);

	// Los giros salen de la base (los administra el admin): solo los que tienen negocios, en su orden.
	const categories = useMemo(() => {
		const present = new Set(inMode.map((b) => b.category));
		const ordered = categoryGroups().flatMap((g) => g.categories.map((c) => c.id));
		return [...ordered.filter((id) => present.has(id)), ...[...present].filter((id) => !ordered.includes(id))];
	}, [inMode, categoryGroups]);

	const visible = useMemo(() => {
		const term = search.trim().toLowerCase();
		return inMode.filter(
			(b) =>
				(!category || b.category === category) &&
				(!term || b.name.toLowerCase().includes(term)) &&
				filters.every((f) => matchesFilter(b, f, liked)),
		);
	}, [inMode, category, search, filters, liked]);

	const changeMode = (m: Mode) => {
		setMode(m);
		setCategory(null);
		setFilters([]);
	};
	const toggleFilter = (f: FilterId) => setFilters((prev) => (prev.includes(f) ? prev.filter((x) => x !== f) : [...prev, f]));

	const header = (
		<View style={{ gap: Spacing.md }}>
			<View style={styles.modes}>
				{MODES.map((m) => {
					const active = m.id === mode;
					return (
						<TouchableOpacity
							key={m.id}
							style={[styles.mode, { backgroundColor: active ? colors.clientBg : colors.inputBg }]}
							onPress={() => changeMode(m.id)}
							activeOpacity={0.85}
						>
							<Ionicons name={m.icon} size={24} color={active ? colors.textOnPrimary : colors.textPrimaryLight} />
							<Text
								style={[styles.modeText, { color: active ? colors.textOnPrimary : colors.textPrimaryLight }]}
								numberOfLines={1}
							>
								{m.label}
							</Text>
						</TouchableOpacity>
					);
				})}
			</View>

			{mode === "errands" ? (
				<ErrandPanel />
			) : (
				<>
					<SearchInput
						value={search}
						onChangeText={setSearch}
						onClear={() => setSearch("")}
						colors={colors}
						placeholder={mode === "services" ? "Buscar servicios" : "Buscar negocios"}
					/>
					<View style={styles.rowWithFilter}>
						<TouchableOpacity
							onPress={() => setFiltersOpen(true)}
							hitSlop={8}
							style={styles.filterBtn}
							accessibilityLabel="Filtros"
						>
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
									<TouchableOpacity
										key={id ?? "all"}
										onPress={() => setCategory(id)}
										style={[styles.filter, { backgroundColor: active ? colors.textPrimaryLight : colors.inputBg }]}
									>
										<Text style={{ color: active ? colors.backgroundLight : colors.textPrimaryLight, fontWeight: FontWeight.semibold, fontSize: FontSize.sm }}>
											{id ? categoryLabel(id) : "Todos"}
										</Text>
									</TouchableOpacity>
								);
							})}
						</ScrollView>
					</View>
				</>
			)}
		</View>
	);

	// En tablet los negocios van en columnas para no estirar cada tarjeta a todo el ancho.
	const columns = useGridColumns(1) > 1 ? 2 : 1;

	const renderItem = ({ item }: { item: Business }) => (
		<View style={columns > 1 ? styles.columnCell : undefined}>
		<BusinessCard
			business={item}
			categoryName={categoryLabel(item.category)}
			shipping={item.fulfillmentModes.includes("delivery") ? shippingBadge(item, feeHints[item.id], deliverySettings) : null}
			onPress={() => navigation.navigate("BusinessDetail", { businessId: item.id })}
		/>
		</View>
	);

	return (
		<View style={[styles.container, { backgroundColor: colors.backgroundLight }]}>
			<TabHeader
				label={firstName ? `¡Hola, ${firstName}!` : "¡Hola!"}
				title={address ? address.name : "Agregar dirección"}
				// Sin dirección guardada no hay nada que elegir: va directo al formulario.
				onTitlePress={() => (address ? setAddressOpen(true) : navigation.navigate("AddressForm", {}))}
				right={<NotificationBell />}
			/>

			<FlatList
				key={`cols${columns}`}
				numColumns={columns}
				columnWrapperStyle={columns > 1 ? styles.columnRow : undefined}
				data={mode === "errands" ? [] : visible}
				keyExtractor={(b) => b.id}
				renderItem={renderItem}
				ListHeaderComponent={header}
				contentContainerStyle={[styles.list, { paddingBottom: tabClearance }]}
				keyboardShouldPersistTaps="handled"
				refreshControl={
					<RefreshControl refreshing={loading} onRefresh={refetch} colors={[colors.clientBg]} tintColor={colors.clientBg} />
				}
				ListEmptyComponent={
					loading || mode === "errands" ? undefined : (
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
			{mode !== "errands" && (
				<FilterSheet
					visible={filtersOpen}
					onClose={() => setFiltersOpen(false)}
					options={FILTERS[mode]}
					selected={filters}
					onToggle={(id) => toggleFilter(id as FilterId)}
					onClear={() => setFilters([])}
				/>
			)}
			{/* Carrito flotante: solo en Inicio y Pedidos. */}
			<CartBar variant="floating" />
			<CocoLoader overlay visible={firstLoad} color={colors.clientBg} />
		</View>
	);
};

const styles = StyleSheet.create({
	columnRow: { gap: Spacing.md },
	columnCell: { flex: 1 },
	container: { flex: 1 },
	top: { flexDirection: "row", alignItems: "center", gap: Spacing.md, paddingHorizontal: Spacing.lg, paddingTop: Spacing.md },
	address: { flexDirection: "row", alignItems: "center", gap: 4, alignSelf: "flex-start", maxWidth: "100%" },
	addressText: { fontSize: FontSize.lg, fontWeight: FontWeight.bold, flexShrink: 1 },
	bell: { width: 44, height: 44, borderRadius: BorderRadius.md, alignItems: "center", justifyContent: "center" },
	bellBadge: { position: "absolute", top: -2, right: -2, minWidth: 18, height: 18, borderRadius: 9, paddingHorizontal: 4, alignItems: "center", justifyContent: "center" },
	bellBadgeText: { fontSize: 11, fontWeight: FontWeight.bold },
	list: { padding: Spacing.lg, gap: Spacing.md, flexGrow: 1, },
	modes: { flexDirection: "row", gap: Spacing.sm },
	mode: { flex: 1, alignItems: "center", gap: 4, paddingVertical: Spacing.md, paddingHorizontal: Spacing.xs, borderRadius: BorderRadius.lg },
	modeText: { fontSize: FontSize.xs, fontWeight: FontWeight.semibold, textAlign: "center" },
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
	filter: { paddingHorizontal: Spacing.md, paddingVertical: 6, borderRadius: BorderRadius.md },
	card: { flexDirection: "row", gap: Spacing.md, padding: Spacing.md, borderRadius: BorderRadius.lg, borderWidth: StyleSheet.hairlineWidth },
	logo: { width: 64, height: 64, borderRadius: BorderRadius.md },
	cardBody: { flex: 1, justifyContent: "center", gap: 2 },
	nameRow: { flexDirection: "row", alignItems: "center", gap: Spacing.sm },
	likeRow: { flexDirection: "row", alignItems: "center", gap: Spacing.sm, marginLeft: "auto" },
	rating: { flexDirection: "row", alignItems: "center", gap: 2 },
	footer: { flexDirection: "row", alignItems: "flex-end", justifyContent: "space-between", marginTop: Spacing.xs },
	shipping: { alignItems: "flex-end" },
	name: { flexShrink: 1, fontSize: FontSize.md, fontWeight: FontWeight.bold },
	meta: { fontSize: FontSize.sm },
	status: { flexDirection: "row", alignItems: "center", gap: 6 },
	dot: { width: 6, height: 6, borderRadius: 3 },
	statusText: { fontSize: FontSize.xs, fontWeight: FontWeight.semibold },
});
