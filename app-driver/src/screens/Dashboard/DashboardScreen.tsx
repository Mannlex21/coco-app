import * as Battery from "expo-battery";
import { locationProblem } from "@/services/locationTask";
import { usePlatformSettings } from "@coco/shared/hooks/supabase/usePlatformSettings";
import { NotificationBell, TabHeader } from "@coco/shared/components";
import { useTabBarClearance } from "@coco/shared/hooks/useTabBarClearance";
import { useEffect, useCallback, useMemo, useState, type ReactElement } from "react";
import {
	Linking,
	Platform,
	AppState,
	View,
	ScrollView,
	StyleSheet,
	TouchableOpacity,
	RefreshControl,
} from "react-native";
import { Text } from "@coco/shared/components/Typography";
import { Ionicons } from "@expo/vector-icons";
import { useFocusEffect, useNavigation } from "@react-navigation/native";
import { useTheme } from "@coco/shared/hooks/useTheme";
import { useIsTablet, useIsWide } from "@coco/shared/hooks/useIsTablet";
import { useAppStore } from "@coco/shared/hooks/useAppStore";
import { useDialog, useSupabaseContext } from "@coco/shared/providers";
import {
	BorderRadius,
	FontSize,
	FontWeight,
	Spacing,
} from "@coco/shared/config/theme";
import {
	fetchDriverLinks,
	fetchDriverOrders,
	fetchDriverAvailability, fetchDriverRating, fetchDriverStats,
} from "@/hooks/driverData";
import { useDailyGoal } from "@/hooks/useDailyGoal";
import { useDriverApproval } from "@/hooks/useDriverApproval";
import { useVehicles } from "@/hooks/useVehicles";
import { goalProgress, MAX_DAILY_GOAL } from "@/utils/goals";
import { ToggleField } from "@coco/shared/components";
import { useDriverActions } from "@/hooks/useDriverActions";
import {
	isActive,
	isOffer,
	useDriverStore,
	type StatsPeriod,
} from "@/hooks/useDriverStore";
import { OrderCard } from "@/components/OrderCard";
import { isOnRoute } from "@/utils/route";
import { DriverCashDue } from "@/components/DriverCashDue";
import { formatMoney } from "@/utils/orderUi";
import { countOf } from "@coco/shared/utils/plural";
import { splitColumns } from "@coco/shared/utils/splitColumns";
import { PAGE, PageColumn, PageTitle } from "@coco/shared/components/WideLayout";

const PERIODS: { id: StatsPeriod; label: string }[] = [
	{ id: "today", label: "Hoy" },
	{ id: "week", label: "7 días" },
	{ id: "month", label: "Mes" },
];

export const DashboardScreen = () => {
	const { colors } = useTheme();
	const tabClearance = useTabBarClearance();
	const isTablet = useIsTablet();
	const wide = useIsWide();
	const navigation = useNavigation<any>();
	const supabase = useSupabaseContext();
	const { showDialog } = useDialog();
	const user = useAppStore((state) => state.user);
	const { setOnline, setIndependentMode } = useDriverActions();
	// Con el mapa activado, estar En línea exige ubicación: el cliente sigue al repartidor.
	const needsLocation = usePlatformSettings("map_")?.map_enabled === 1;

	const orders = useDriverStore((state) => state.orders);
	const links = useDriverStore((state) => state.links);
	const isOnline = useDriverStore((state) => state.isOnline);
	const independentMode = useDriverStore((state) => state.independentMode);
	const stats = useDriverStore((state) => state.stats);
	const rating = useDriverStore((state) => state.rating);
	const { goal, setGoal } = useDailyGoal();
	const { approval, reason, reload: reloadApproval } = useDriverApproval();
	const { vehicles, loaded: vehiclesLoaded, reload: reloadVehicles } = useVehicles();
	// El administrador aprueba la cuenta y el repartidor registra un vehículo: sin ambas cosas no puede ir En línea.
	const noVehicles = vehiclesLoaded && vehicles.length === 0;
	const blockedReason =
		approval === "rejected"
			? `Tu solicitud de repartidor fue rechazada${reason ? `: ${reason}` : "."}`
			: approval === "pending"
				? "Tu cuenta está en revisión. Podrás ponerte En línea cuando el administrador la apruebe."
				: noVehicles
					? "Registra un vehículo en Perfil → Mis vehículos para ponerte En línea."
					: null;
	// Sin zonas donde trabajar no le llega ninguna oferta: se le avisa en Inicio hasta que agregue una.
	const [zoneCount, setZoneCount] = useState<number | null>(null);
	const reloadZones = useCallback(async () => {
		if (!user?.id) return;
		const { count, error } = await supabase
			.from("driver_coverage")
			.select("municipality_key", { count: "exact", head: true })
			.eq("driver_id", user.id);
		if (!error) setZoneCount(count ?? 0);
	}, [supabase, user?.id]);
	useFocusEffect(
		useCallback(() => {
			reloadApproval();
			reloadVehicles().catch(() => null);
			void reloadZones();
		}, [reloadApproval, reloadVehicles, reloadZones]),
	);

	const [period, setPeriod] = useState<StatsPeriod>("today");
	const [saving, setSaving] = useState(false);
	const [refreshing, setRefreshing] = useState(false);

	const activeOrders = useMemo(() => orders.filter(isActive), [orders]);
	const offers = useMemo(() => orders.filter(isOffer), [orders]);
	const routeCount = useMemo(() => orders.filter(isOnRoute).length, [orders]);
	const invitations = links.filter((l) => l.status === "pending").length;
	const hasBusinesses = links.some((l) => l.status === "active");
	const current = stats?.[period] ?? { deliveries: 0, independentEarnings: 0 };
	const todayDone = stats?.today.deliveries ?? 0;
	// "En turno" solo aplica a quien tiene negocios propios activos y sin pausa.
	const shiftLinks = links.filter((l) => l.onShift !== null);
	const onShift = shiftLinks.some((l) => l.onShift);

	const fail = (message: string) =>
		showDialog({ title: "Error", message, intent: "error" });

	const toggle = async (action: () => Promise<void>) => {
		setSaving(true);
		try {
			await action();
		} catch (error: any) {
			fail(error?.message ?? "No se pudo guardar el cambio.");
		} finally {
			setSaving(false);
		}
	};

	const goOnline = async (value: boolean) => {
		const problem = value && needsLocation ? await locationProblem(true) : null;
		if (problem) throw new Error(problem);
		await setOnline(value);
		if (value && needsLocation) await warnBatterySaver();
	};

	// Con el ahorro de batería del teléfono encendido, Android recorta la ubicación y el cliente deja de verlo. Solo se
	// avisa si está encendido (no bloquea). La «optimización» por app no se usa: viene activa en casi todos.
	const warnBatterySaver = async () => {
		if (Platform.OS !== "android" || !(await Battery.isLowPowerModeEnabledAsync().catch(() => false))) return;
		showDialog({
			title: "Quita el ahorro de batería",
			message: "Tienes encendido el ahorro de batería: apágalo para que el cliente siga viendo tu ubicación.",
			intent: "info",
			type: "options",
			onConfirm: () =>
				void Linking.sendIntent("android.settings.BATTERY_SAVER_SETTINGS").catch(() => Linking.openSettings()),
		});
	};

	// Si quitó el permiso o apagó el GPS estando En línea, pasa a Fuera de línea (al abrir o volver a la app).
	useEffect(() => {
		if (!isOnline || !needsLocation) return;
		const check = async () => {
			const problem = await locationProblem(false);
			if (!problem) return;
			await setOnline(false);
			// «Volver a activar» vuelve a pedir el permiso o el GPS y regresa a En línea.
			showDialog({
				title: "Quedaste fuera de línea",
				message: problem,
				intent: "error",
				type: "options",
				confirmText: "Volver a activar",
				onConfirm: () => void toggle(() => goOnline(true)),
			});
		};
		const run = () => void check().catch((err) => console.error("No se pudo revisar la ubicación:", err));
		run();
		const sub = AppState.addEventListener("change", (state) => {
			if (state === "active") run();
		});
		return () => sub.remove();
		// eslint-disable-next-line react-hooks/exhaustive-deps
	}, [isOnline, needsLocation]);

	const onRefresh = async () => {
		if (!user) return;
		setRefreshing(true);
		try {
			const store = useDriverStore.getState();
			// Todo lo que pinta el inicio: pedidos y ofertas, vínculos, estadísticas, calificación,
			// disponibilidad, aprobación y vehículos.
			const [result, linksResult, statsResult, ratingResult, availability] = await Promise.all([
				fetchDriverOrders(supabase),
				fetchDriverLinks(supabase, user.id),
				fetchDriverStats(supabase),
				fetchDriverRating(supabase),
				fetchDriverAvailability(supabase, user.id),
				reloadApproval(),
				reloadVehicles(),
			]);
			store.setOrders(result.orders, result.historyDone);
			store.setLinks(linksResult);
			store.setStats(statsResult);
			store.setRating(ratingResult);
			store.setAvailability(availability.isOnline, availability.independentMode);
		} catch {
			fail("No se pudo actualizar. Revisa tu conexión.");
		} finally {
			setRefreshing(false);
		}
	};

	const cardColors = {
		backgroundColor: colors.surfaceLight,
		borderColor: colors.borderLight,
	};

	// Tarjetas en el orden de siempre; en tablet se reparten en columnas contiguas (2, o 3 si hay mucho ancho).
	const cards = [
		/* En línea */
		<View
			key="status"
			style={[
				styles.card,
				cardColors,
				isOnline && { borderColor: colors.success, borderWidth: 1 },
			]}
		>
			<ToggleField
				label={isOnline ? "En línea" : "Fuera de línea"}
				activeDescription="Recibes pedidos de tus negocios y ofertas disponibles."
				inactiveDescription="Conéctate para que te asignen pedidos y recibir ofertas."
				value={isOnline}
				disabled={saving || (!isOnline && !!blockedReason)}
				onValueChange={(v) => toggle(() => goOnline(v))}
			/>
			{!!blockedReason && (
				<Text style={[styles.hint, { color: colors.warning, fontWeight: FontWeight.semibold }]}>
					{blockedReason}
				</Text>
			)}
			{shiftLinks.length > 0 && (
				<Text
					style={[
						styles.hint,
						{
							color: onShift ? colors.success : colors.textSecondaryLight,
							fontWeight: FontWeight.semibold,
						},
					]}
				>
					{onShift ? "En turno con tu negocio" : "Fuera de turno: puedes tomar ofertas"}
				</Text>
			)}
			{hasBusinesses && (
				<ToggleField
					label="Modo independiente"
					activeDescription="Recibes ofertas de otros negocios cuando no estés en tu turno."
					inactiveDescription="Recibe ofertas de otros negocios cuando no estés en tu turno."
					value={independentMode}
					disabled={saving}
					onValueChange={(v) => toggle(() => setIndependentMode(v))}
				/>
			)}
		</View>,


		/* Efectivo por entregar a los negocios */
		<DriverCashDue key="cash" />,

		/* Entregas en curso */
		activeOrders.length > 0 && (
			<View key="active" style={styles.section}>
				<Text style={[styles.sectionTitle, { color: colors.textPrimaryLight }]}>
					Entrega en curso
				</Text>
				{activeOrders.map((order) => (
					<OrderCard
						key={order.id}
						order={order}
						onPress={() =>
							navigation.navigate("OrderDetail", { orderId: order.id })
						}
					/>
				))}
			</View>
		),

		/* Estadísticas */
		<View key="stats" style={[styles.card, cardColors, styles.stack]}>
			<View style={[styles.rowBetween, { flexWrap: "wrap" }]}>
				<Text style={[styles.sectionTitle, { color: colors.textPrimaryLight }]}>
					Tus entregas
				</Text>
				<View style={styles.periods}>
					{PERIODS.map((p) => {
						const selected = p.id === period;
						return (
							<TouchableOpacity
								key={p.id}
								onPress={() => setPeriod(p.id)}
								style={[
									styles.periodChip,
									{
										backgroundColor: selected
											? colors.textPrimaryLight
											: colors.inputBg,
									},
								]}
							>
								<Text
									style={{
										fontSize: FontSize.xs,
										fontWeight: FontWeight.semibold,
										color: selected
											? colors.backgroundLight
											: colors.textSecondaryLight,
									}}
								>
									{p.label}
								</Text>
							</TouchableOpacity>
						);
					})}
				</View>
			</View>

			<View style={styles.statsRow}>
				<View style={[styles.stat, cardColors]}>
					<Text style={[styles.statValue, { color: colors.textPrimaryLight }]}>
						{current.deliveries}
					</Text>
					<Text style={[styles.hint, { color: colors.textSecondaryLight }]}>
						Entregas
					</Text>
				</View>
				<View style={[styles.stat, cardColors]}>
					<Text style={[styles.statValue, { color: colors.textPrimaryLight }]}>
						{formatMoney(current.independentEarnings)}
					</Text>
					<Text style={[styles.hint, { color: colors.textSecondaryLight }]}>
						Envíos como independiente
					</Text>
				</View>
			</View>
			<Text style={[styles.note, { color: colors.textSecondaryLight }]}>
				Lo que te paga un negocio propio se acuerda con él, fuera de la app.
			</Text>
		</View>,

		/* Meta del día */
		<View key="goal" style={[styles.card, cardColors, styles.stack]}>
			<View style={styles.rowBetween}>
				<Text style={[styles.label, { color: colors.textPrimaryLight }]}>
					Meta de hoy: {todayDone} / {goal}
				</Text>
				<View style={styles.periods}>
					<TouchableOpacity
						onPress={() => setGoal(goal - 1)}
						disabled={goal <= 1}
						hitSlop={8}
					>
						<Ionicons name="remove-circle-outline" size={24} color={colors.driverBg} />
					</TouchableOpacity>
					<TouchableOpacity
						onPress={() => setGoal(goal + 1)}
						disabled={goal >= MAX_DAILY_GOAL}
						hitSlop={8}
					>
						<Ionicons name="add-circle-outline" size={24} color={colors.driverBg} />
					</TouchableOpacity>
				</View>
			</View>
			<View style={[styles.bar, { backgroundColor: colors.borderLight }]}>
				<View
					style={{
						width: `${goalProgress(todayDone, goal) * 100}%`,
						height: "100%",
						borderRadius: BorderRadius.full,
						backgroundColor: todayDone >= goal ? colors.success : colors.driverBg,
					}}
				/>
			</View>
			{todayDone >= goal && (
				<Text style={[styles.hint, { color: colors.success }]}>
					¡Meta cumplida! 🎉
				</Text>
			)}
		</View>,
	].filter(Boolean);
	const columns = wide ? 3 : isTablet ? 2 : 1;
	// Peso aproximado de cada tarjeta (1 ≈ 100 px de alto); el efectivo a veces no se muestra y la entrega en curso crece con los pedidos.
	const parts = splitColumns(cards as ReactElement[], { status: 1.5, cash: 0.7, active: 1 + 1.4 * activeOrders.length, stats: 3, goal: 1.8 }, columns);

	const ratingCard = (
		<TouchableOpacity
			activeOpacity={0.8}
			onPress={() => navigation.navigate("Reviews")}
			style={[styles.ratingCard, { backgroundColor: colors.surfaceLight, borderColor: colors.borderLight }]}
		>
			<Text style={[styles.ratingTitle, { color: colors.textPrimaryLight }]}>Calificación</Text>
			<View style={styles.ratingRow}>
				<Text style={[styles.ratingHero, { color: colors.textPrimaryLight }]}>{rating?.average?.toFixed(1) ?? "—"}</Text>
				<View style={{ flex: 1, gap: 4 }}>
					<View style={{ flexDirection: "row" }}>
						{[1, 2, 3, 4, 5].map((s) => (
							<Ionicons key={s} name={s <= Math.round(rating?.average ?? 0) ? "star" : "star-outline"} size={14} color={colors.textPrimaryLight} />
						))}
					</View>
					<Text style={{ color: colors.textSecondaryLight, fontSize: FontSize.xs }}>
						{countOf(rating?.total ?? 0, "calificación", "calificaciones")}
					</Text>
				</View>
				<Text style={{ color: colors.textSecondaryLight, fontSize: FontSize.sm }}>Ver comentarios</Text>
				<Ionicons name="chevron-forward" size={16} color={colors.textSecondaryLight} />
			</View>
		</TouchableOpacity>
	);

	const banners = (
		<>
			{approval === "approved" && zoneCount === 0 && (
				<TouchableOpacity
					style={[styles.banner, { backgroundColor: colors.warningLight, borderColor: colors.warning }]}
					onPress={() => navigation.navigate("Coverage")}
					activeOpacity={0.8}
					accessibilityRole="button"
				>
					<Ionicons name="map-outline" size={22} color={colors.warning} />
					<Text style={[styles.bannerText, { color: colors.textPrimaryLight }]}>
						Elige las zonas donde trabajas para recibir ofertas
					</Text>
					<Ionicons name="chevron-forward" size={18} color={colors.textSecondaryLight} />
				</TouchableOpacity>
			)}
			{invitations > 0 && (
				<TouchableOpacity
					style={[
						styles.banner,
						{
							backgroundColor: colors.warningLight,
							borderColor: colors.warning,
						},
					]}
					onPress={() => navigation.navigate("Businesses")}
					activeOpacity={0.8}
				>
					<Ionicons name="mail-unread-outline" size={22} color={colors.warning} />
					<Text style={[styles.bannerText, { color: colors.textPrimaryLight }]}>
						Tienes {invitations}{" "}
						{invitations === 1
							? "invitación pendiente"
							: "invitaciones pendientes"}
					</Text>
					<Ionicons name="chevron-forward" size={18} color={colors.textSecondaryLight} />
				</TouchableOpacity>
			)}

			{routeCount > 0 && (
				<TouchableOpacity
					style={[styles.banner, { backgroundColor: colors.surfaceLight, borderColor: colors.driverBg }]}
					onPress={() => navigation.navigate("MyRoute")}
					activeOpacity={0.85}
					accessibilityRole="button"
				>
					<Ionicons name="map" size={22} color={colors.driverBg} />
					<Text style={[styles.bannerText, { color: colors.textPrimaryLight }]}>
						Mi ruta · {routeCount} {routeCount === 1 ? "pedido en curso" : "pedidos en curso"}
					</Text>
					<Ionicons name="chevron-forward" size={18} color={colors.textSecondaryLight} />
				</TouchableOpacity>
			)}

			{/* Ofertas */}
			{offers.length > 0 && (
				<TouchableOpacity
					style={[
						styles.banner,
						{
							backgroundColor: colors.driverBg,
							borderColor: colors.driverBg,
						},
					]}
					onPress={() =>
						navigation.navigate("Pedidos", { tab: "offers", at: Date.now() })
					}
					activeOpacity={0.85}
				>
					<Ionicons name="megaphone" size={22} color={colors.textOnPrimary} />
					<Text style={[styles.bannerText, { color: colors.textOnPrimary }]}>
						{offers.length}{" "}
						{offers.length === 1
							? "pedido disponible"
							: "pedidos disponibles"}
					</Text>
					<Ionicons name="chevron-forward" size={18} color={colors.textOnPrimary} />
				</TouchableOpacity>
			)}
		</>
	);

	return (
		<View
			style={[styles.container, { backgroundColor: colors.backgroundLight }]}
		>
			<PageColumn max={PAGE.grid}>
				{/* En pantalla ancha saludo y campana están en la barra de arriba (TopNav). */}
				{wide ? (
					<PageTitle title="Inicio" />
				) : (
					<TabHeader
						label={`¡Hola, ${user?.name?.split(" ")[0] ?? "repartidor"}!`}
						title="Coco Repartidor"
						right={<NotificationBell />}
					/>
				)}
				<ScrollView
					contentContainerStyle={[
						styles.content,
						{ paddingTop: Spacing.md, paddingBottom: tabClearance },
					]}
					refreshControl={
						<RefreshControl
							refreshing={refreshing}
							onRefresh={onRefresh}
							colors={[colors.driverBg]}
						/>
					}
				>
					{columns === 1 ? (
						// Celular: En línea, efectivo por entregar, calificación y luego lo demás.
						<>
							{cards.slice(0, 2)}
							{ratingCard}
							{banners}
							{cards.slice(2)}
						</>
					) : (
						<>
							{ratingCard}
							{banners}
							<View style={styles.columns}>
								{parts.map((part, c) => (
									<View key={c} style={styles.column}>
										{part}
									</View>
								))}
							</View>
						</>
					)}
				</ScrollView>
			</PageColumn>
		</View>
	);
};

const styles = StyleSheet.create({
	ratingCard: { borderRadius: BorderRadius.lg, borderWidth: 1, padding: Spacing.md, gap: Spacing.sm },
	ratingTitle: { fontSize: FontSize.md, fontWeight: FontWeight.bold },
	ratingRow: { flexDirection: "row", alignItems: "center", gap: Spacing.sm },
	ratingHero: { fontSize: FontSize.xxl * 1.5, fontWeight: FontWeight.black, marginRight: Spacing.sm },
	container: { flex: 1 },
	content: {
		paddingHorizontal: Spacing.md,
		gap: Spacing.md,
	},
	title: { fontSize: FontSize.title, fontWeight: FontWeight.black },
	card: {
		borderRadius: BorderRadius.lg,
		borderWidth: 1,
		padding: Spacing.md,
	},
	rowBetween: {
		flexDirection: "row",
		alignItems: "center",
		justifyContent: "space-between",
		gap: Spacing.md,
	},
	divider: {
		borderTopWidth: StyleSheet.hairlineWidth,
		marginTop: Spacing.md,
		paddingTop: Spacing.md,
	},
	cardTitle: { fontSize: FontSize.lg, fontWeight: FontWeight.bold },
	label: { fontSize: FontSize.md, fontWeight: FontWeight.medium },
	hint: { fontSize: FontSize.sm, marginTop: 2 },
	banner: {
		flexDirection: "row",
		alignItems: "center",
		gap: Spacing.sm,
		borderRadius: BorderRadius.lg,
		borderWidth: 1,
		padding: Spacing.md,
	},
	bannerText: {
		flex: 1,
		fontSize: FontSize.md,
		fontWeight: FontWeight.semibold,
	},
	section: { gap: Spacing.sm },
	stack: { gap: Spacing.sm },

	columns: { flexDirection: "row", gap: Spacing.md, alignItems: "flex-start" },
	column: { flex: 1, gap: Spacing.md },
	sectionTitle: { fontSize: FontSize.lg, fontWeight: FontWeight.bold },
	periods: { flexDirection: "row", gap: 6 },
	periodChip: {
		borderRadius: BorderRadius.md,
		paddingHorizontal: Spacing.sm + 2,
		paddingVertical: 4,
	},
	statsRow: { flexDirection: "row", gap: Spacing.sm },
	stat: {
		flex: 1,
		borderRadius: BorderRadius.lg,
		borderWidth: 1,
		padding: Spacing.md,
	},
	statValue: { fontSize: FontSize.xxl, fontWeight: FontWeight.black },
	note: { fontSize: FontSize.xs },
	bar: { height: 8, borderRadius: BorderRadius.full, overflow: "hidden" },
});
