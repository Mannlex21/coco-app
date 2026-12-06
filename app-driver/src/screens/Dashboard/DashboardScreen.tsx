import { useMemo, useState } from "react";
import {
	View,
	Text,
	ScrollView,
	StyleSheet,
	Switch,
	TouchableOpacity,
	RefreshControl,
} from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { useNavigation } from "@react-navigation/native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useTheme } from "@coco/shared/hooks/useTheme";
import { useAppStore } from "@coco/shared/hooks/useAppStore";
import { useDialog, useSupabaseContext } from "@coco/shared/providers";
import {
	BorderRadius,
	FontSize,
	FontWeight,
	Shadow,
	Spacing,
} from "@coco/shared/config/theme";
import {
	fetchDriverLinks,
	fetchDriverOrders,
} from "@/hooks/driverData";
import { useDriverActions } from "@/hooks/useDriverActions";
import { isActive, isOffer, useDriverStore } from "@/hooks/useDriverStore";
import { OrderCard } from "@/components/OrderCard";
import { computeStats, formatMoney, type StatsPeriod } from "@/utils/orderUi";

const PERIODS: { id: StatsPeriod; label: string }[] = [
	{ id: "today", label: "Hoy" },
	{ id: "week", label: "Semana" },
	{ id: "month", label: "Mes" },
];

export const DashboardScreen = () => {
	const { colors } = useTheme();
	const insets = useSafeAreaInsets();
	const navigation = useNavigation<any>();
	const supabase = useSupabaseContext();
	const { showDialog } = useDialog();
	const user = useAppStore((state) => state.user);
	const { setOnline, setIndependentMode } = useDriverActions();

	const orders = useDriverStore((state) => state.orders);
	const links = useDriverStore((state) => state.links);
	const isOnline = useDriverStore((state) => state.isOnline);
	const independentMode = useDriverStore((state) => state.independentMode);

	const [period, setPeriod] = useState<StatsPeriod>("today");
	const [saving, setSaving] = useState(false);
	const [refreshing, setRefreshing] = useState(false);

	const activeOrders = useMemo(() => orders.filter(isActive), [orders]);
	const offers = useMemo(() => orders.filter(isOffer), [orders]);
	const stats = useMemo(() => computeStats(orders), [orders]);
	const invitations = links.filter((l) => l.status === "pending").length;
	const hasBusinesses = links.some((l) => l.status === "active");
	const current = stats[period];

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

	const onRefresh = async () => {
		if (!user) return;
		setRefreshing(true);
		try {
			const store = useDriverStore.getState();
			store.setOrders(await fetchDriverOrders(supabase));
			store.setLinks(await fetchDriverLinks(supabase, user.id));
		} catch {
			fail("No se pudo actualizar. Revisa tu conexión.");
		} finally {
			setRefreshing(false);
		}
	};

	return (
		<View
			style={[styles.container, { backgroundColor: colors.backgroundLight }]}
		>
			<ScrollView
				contentContainerStyle={[
					styles.content,
					{ paddingTop: insets.top + Spacing.sm },
				]}
				refreshControl={
					<RefreshControl
						refreshing={refreshing}
						onRefresh={onRefresh}
						colors={[colors.driverBg]}
					/>
				}
			>
				<Text style={[styles.title, { color: colors.textPrimaryLight }]}>
					¡Hola, {user?.name?.split(" ")[0] ?? "repartidor"}!
				</Text>

				{/* En línea */}
				<View
					style={[
						styles.card,
						Shadow.sm,
						{
							backgroundColor: colors.surfaceLight,
							borderColor: isOnline
								? colors.success
								: colors.borderLight,
						},
					]}
				>
					<View style={styles.rowBetween}>
						<View style={{ flex: 1 }}>
							<Text
								style={[
									styles.cardTitle,
									{ color: colors.textPrimaryLight },
								]}
							>
								{isOnline ? "En línea" : "Fuera de línea"}
							</Text>
							<Text
								style={[
									styles.hint,
									{ color: colors.textSecondaryLight },
								]}
							>
								{isOnline
									? "Recibes pedidos de tus negocios y ofertas disponibles."
									: "Conéctate para que te asignen pedidos y recibir ofertas."}
							</Text>
						</View>
						<Switch
							value={isOnline}
							disabled={saving}
							onValueChange={(v) => toggle(() => setOnline(v))}
							trackColor={{
								false: colors.borderLight,
								true: colors.success,
							}}
						/>
					</View>

					{hasBusinesses && (
						<View
							style={[
								styles.rowBetween,
								styles.divider,
								{ borderTopColor: colors.borderLight },
							]}
						>
							<View style={{ flex: 1 }}>
								<Text
									style={[
										styles.label,
										{ color: colors.textPrimaryLight },
									]}
								>
									Modo independiente
								</Text>
								<Text
									style={[
										styles.hint,
										{ color: colors.textSecondaryLight },
									]}
								>
									Recibe ofertas de otros negocios cuando no
									estés en tu turno.
								</Text>
							</View>
							<Switch
								value={independentMode}
								disabled={saving}
								onValueChange={(v) =>
									toggle(() => setIndependentMode(v))
								}
								trackColor={{
									false: colors.borderLight,
									true: colors.driverBg,
								}}
							/>
						</View>
					)}
				</View>

				{invitations > 0 && (
					<TouchableOpacity
						style={[
							styles.banner,
							{ backgroundColor: colors.warningLight },
						]}
						onPress={() => navigation.navigate("Businesses")}
						activeOpacity={0.8}
					>
						<Ionicons
							name="mail-unread-outline"
							size={22}
							color={colors.warning}
						/>
						<Text
							style={[
								styles.bannerText,
								{ color: colors.textPrimaryLight },
							]}
						>
							Tienes {invitations}{" "}
							{invitations === 1
								? "invitación pendiente"
								: "invitaciones pendientes"}
						</Text>
						<Ionicons
							name="chevron-forward"
							size={18}
							color={colors.textSecondaryLight}
						/>
					</TouchableOpacity>
				)}

				{/* Entregas en curso */}
				{activeOrders.length > 0 && (
					<View style={styles.section}>
						<Text
							style={[
								styles.sectionTitle,
								{ color: colors.textPrimaryLight },
							]}
						>
							Entrega en curso
						</Text>
						{activeOrders.map((order) => (
							<OrderCard
								key={order.id}
								order={order}
								onPress={() =>
									navigation.navigate("OrderDetail", {
										orderId: order.id,
									})
								}
							/>
						))}
					</View>
				)}

				{/* Ofertas */}
				{offers.length > 0 && (
					<TouchableOpacity
						style={[
							styles.banner,
							{ backgroundColor: colors.driverBg },
						]}
						onPress={() =>
							navigation.navigate("Pedidos", {
								tab: "offers",
								at: Date.now(),
							})
						}
						activeOpacity={0.85}
					>
						<Ionicons name="megaphone" size={22} color="#fff" />
						<Text style={[styles.bannerText, { color: "#fff" }]}>
							{offers.length}{" "}
							{offers.length === 1
								? "pedido disponible"
								: "pedidos disponibles"}
						</Text>
						<Ionicons name="chevron-forward" size={18} color="#fff" />
					</TouchableOpacity>
				)}

				{/* Estadísticas */}
				<View style={styles.section}>
					<View style={styles.rowBetween}>
						<Text
							style={[
								styles.sectionTitle,
								{ color: colors.textPrimaryLight },
							]}
						>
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
													? colors.driverBg
													: colors.surfaceLight,
												borderColor: selected
													? colors.driverBg
													: colors.borderLight,
											},
										]}
									>
										<Text
											style={{
												fontSize: FontSize.xs,
												fontWeight: FontWeight.semibold,
												color: selected
													? "#fff"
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
						<View
							style={[
								styles.stat,
								Shadow.sm,
								{ backgroundColor: colors.surfaceLight },
							]}
						>
							<Text
								style={[
									styles.statValue,
									{ color: colors.textPrimaryLight },
								]}
							>
								{current.deliveries}
							</Text>
							<Text
								style={[
									styles.hint,
									{ color: colors.textSecondaryLight },
								]}
							>
								Entregas
							</Text>
						</View>
						<View
							style={[
								styles.stat,
								Shadow.sm,
								{ backgroundColor: colors.surfaceLight },
							]}
						>
							<Text
								style={[
									styles.statValue,
									{ color: colors.textPrimaryLight },
								]}
							>
								{formatMoney(current.independentEarnings)}
							</Text>
							<Text
								style={[
									styles.hint,
									{ color: colors.textSecondaryLight },
								]}
							>
								Envíos como independiente
							</Text>
						</View>
					</View>
					<Text
						style={[styles.note, { color: colors.textSecondaryLight }]}
					>
						Lo que te paga un negocio propio se acuerda con él, fuera
						de la app.
					</Text>
				</View>
			</ScrollView>
		</View>
	);
};

const styles = StyleSheet.create({
	container: { flex: 1 },
	content: {
		paddingHorizontal: Spacing.md,
		paddingBottom: 100,
		gap: Spacing.md,
	},
	title: { fontSize: FontSize.title, fontWeight: FontWeight.black },
	card: {
		borderRadius: BorderRadius.lg,
		borderWidth: 1.5,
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
		padding: Spacing.md,
	},
	bannerText: {
		flex: 1,
		fontSize: FontSize.md,
		fontWeight: FontWeight.semibold,
	},
	section: { gap: Spacing.sm },
	sectionTitle: { fontSize: FontSize.lg, fontWeight: FontWeight.bold },
	periods: { flexDirection: "row", gap: 6 },
	periodChip: {
		borderWidth: 1,
		borderRadius: BorderRadius.full,
		paddingHorizontal: Spacing.sm + 2,
		paddingVertical: 4,
	},
	statsRow: { flexDirection: "row", gap: Spacing.sm },
	stat: {
		flex: 1,
		borderRadius: BorderRadius.lg,
		padding: Spacing.md,
	},
	statValue: { fontSize: FontSize.xxl, fontWeight: FontWeight.black },
	note: { fontSize: FontSize.xs },
});
