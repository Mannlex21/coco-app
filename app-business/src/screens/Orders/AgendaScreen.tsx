import { useMemo, useState } from "react";
import {
	View,
	StyleSheet,
	FlatList,
	RefreshControl,
	ScrollView,
	TouchableOpacity,
} from "react-native";
import { Text } from "@coco/shared/components/Typography";
import { Ionicons } from "@expo/vector-icons";
import { useNavigation } from "@react-navigation/native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import type { Order } from "@coco/shared/core/entities";
import { useTheme } from "@coco/shared/hooks/useTheme";
import { useAppStore } from "@coco/shared/hooks/useAppStore";
import { useOrders } from "@coco/shared/hooks/supabase/useOrders";
import { usePlatformSettings } from "@coco/shared/hooks/supabase/usePlatformSettings";
import { BorderRadius, FontSize, FontWeight, Spacing } from "@coco/shared/config/theme";
import { EmptyState, MonthCalendar, NumberStepper } from "@coco/shared/components";
import { dayKey, dayKeyIn, formatLongDate, todayIn } from "@coco/shared/utils/calendar";
import { useBusinessTimezone } from "@/hooks/useBusinessTimezone";
import { OrderStatusBadge } from "@/screens/Orders/components/OrderStatusBadge";
import { OrdersScreen } from "@/screens/Orders/OrdersScreen";
import {
	AGENDA_TABS,
	EMPTY_AGENDA,
	agendaMatches,
	formatDeposit,
	isAppointment,
	type AgendaTab,
} from "@/screens/Orders/agendaUi";
import { formatAppointment, formatMoney } from "@/screens/Orders/orderUi";

/** Agenda de citas: calendario, próximos (rango de días ajustable), historial y casos especiales. */
export const AgendaScreen = () => {
	const navigation = useNavigation<any>();
	const insets = useSafeAreaInsets();
	const { colors } = useTheme();
	const business = useAppStore((s) => s.activeBusiness);
	const { orders, loadings, onRefresh } = useOrders();
	const settings = usePlatformSettings("service_");
	const minDeposit = settings?.service_min_deposit ?? 0;
	const needsDeposit = !!business && business.depositAmount < minDeposit;
	const [tab, setTab] = useState<AgendaTab>("upcoming");
	const [days, setDays] = useState(7);
	const timezone = useBusinessTimezone();
	// El calendario trabaja con el día en la zona del negocio, no en la del teléfono.
	const [day, setDay] = useState<Date>(() => todayIn(timezone));
	// Si el negocio también vende o entrega, sus pedidos van en la otra vista.
	const [view, setView] = useState<"agenda" | "orders">("agenda");
	const hasOrders = business?.fulfillmentModes.some((m) => m !== "service") ?? false;

	const appointments = useMemo(() => orders.filter(isAppointment), [orders]);
	const marked = useMemo(
		() =>
			new Set(
				appointments
					.filter((o) => o.status !== "cancelled")
					.map((o) => dayKeyIn(o.scheduledFor!, timezone)),
			),
		[appointments, timezone],
	);

	const visible = useMemo(() => {
		const now = new Date();
		let list = appointments.filter((o) => agendaMatches(tab, o, days, now));
		if (tab === "calendar") list = list.filter((o) => dayKeyIn(o.scheduledFor!, timezone) === dayKey(day));
		const asc = tab === "upcoming" || tab === "calendar";
		return list.sort((a, b) =>
			asc
				? a.scheduledFor!.getTime() - b.scheduledFor!.getTime()
				: b.scheduledFor!.getTime() - a.scheduledFor!.getTime(),
		);
	}, [appointments, tab, days, day, timezone]);

	const pending = appointments.filter((o) => o.status === "pending").length;

	const segment = hasOrders ? (
		<View style={styles.segment}>
			{(["agenda", "orders"] as const).map((v) => (
				<TouchableOpacity
					key={v}
					style={[
						styles.segmentButton,
						{ borderColor: colors.businessBg },
						view === v && { backgroundColor: colors.businessBg },
					]}
					onPress={() => setView(v)}
				>
					<Text style={{ color: view === v ? colors.textOnPrimary : colors.businessBg, fontWeight: FontWeight.semibold }}>
						{v === "agenda" ? "Citas" : "Pedidos"}
					</Text>
				</TouchableOpacity>
			))}
		</View>
	) : null;

	const header = (
		<View style={{ paddingTop: insets.top + Spacing.sm }}>
			<View style={styles.header}>
				<Text style={[styles.title, { color: colors.textPrimaryLight }]}>Agenda</Text>
				{business && (
					<Text style={{ color: colors.textSecondaryLight, fontSize: FontSize.sm }} numberOfLines={1}>
						{business.name}
					</Text>
				)}
			</View>
			{segment}
			{needsDeposit && (
				<TouchableOpacity
					style={[styles.banner, { backgroundColor: colors.warningLight, borderColor: colors.warning }]}
					onPress={() => navigation.navigate("PaymentSettings")}
					activeOpacity={0.8}
				>
					<Ionicons name="alert-circle-outline" size={20} color={colors.warning} />
					<Text style={{ color: colors.textPrimaryLight, flex: 1, fontSize: FontSize.sm }}>
						Tus clientes aún no pueden agendar: fija un apartado de al menos ${minDeposit.toFixed(0)}.
					</Text>
					<Ionicons name="chevron-forward" size={18} color={colors.textSecondaryLight} />
				</TouchableOpacity>
			)}
		</View>
	);

	if (view === "orders") {
		return (
			<View style={{ flex: 1, backgroundColor: colors.backgroundLight }}>
				<View style={{ paddingTop: insets.top }}>{segment}</View>
				<OrdersScreen embedded />
			</View>
		);
	}

	return (
		<View style={{ flex: 1, backgroundColor: colors.backgroundLight }}>
			{header}
			<View style={[styles.tabsWrap, { borderBottomColor: colors.borderLight }]}>
				<ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.tabs}>
					{AGENDA_TABS.map((t) => {
						const active = tab === t.id;
						return (
							<TouchableOpacity
								key={t.id}
								style={[
									styles.tabButton,
									{
										borderBottomColor: active
											? colors.textPrimaryLight
											: colors.backgroundLight,
									},
								]}
								onPress={() => setTab(t.id)}
							>
								<Text
									style={{
										fontSize: FontSize.sm,
										color: active ? colors.textPrimaryLight : colors.textSecondaryLight,
										fontWeight: active ? FontWeight.bold : FontWeight.medium,
									}}
								>
									{t.title}
								</Text>
								{t.id === "upcoming" && pending > 0 && (
									<View style={[styles.bubble, { backgroundColor: colors.warning }]}>
										<Text style={[styles.bubbleText, { color: colors.textOnPrimary }]}>
											{pending}
										</Text>
									</View>
								)}
							</TouchableOpacity>
						);
					})}
				</ScrollView>
			</View>

			<FlatList
				data={visible}
				keyExtractor={(o) => o.id}
				contentContainerStyle={styles.list}
				refreshControl={<RefreshControl refreshing={loadings.refresh} onRefresh={onRefresh} colors={[colors.businessBg]} />}
				ListHeaderComponent={
					tab === "calendar" ? (
						<View style={styles.pad}>
							<MonthCalendar selected={day} onSelect={setDay} marked={marked} />
							<Text style={[styles.dayTitle, { color: colors.textPrimaryLight }]}>{formatLongDate(day)}</Text>
						</View>
					) : tab === "upcoming" ? (
						<View style={styles.pad}>
							<NumberStepper
								label="Mostrar próximos (días)"
								description="Incluye las solicitudes por confirmar y las citas que faltan por cerrar."
								value={days}
								min={1}
								max={60}
								onChange={setDays}
							/>
						</View>
					) : undefined
				}
				renderItem={({ item }) => (
					<AppointmentCard
						order={item}
						onPress={() => navigation.navigate("OrderDetail", { orderId: item.id })}
					/>
				)}
				ListEmptyComponent={
					<EmptyState
						isFiltering={false}
						colors={colors}
						title={EMPTY_AGENDA[tab].title}
						description={EMPTY_AGENDA[tab].description}
					/>
				}
			/>
		</View>
	);
};

const AppointmentCard = ({ order, onPress }: { order: Order; onPress: () => void }) => {
	const { colors } = useTheme();
	const timezone = useBusinessTimezone();
	const deposit = formatDeposit(order, timezone);
	const overdue = order.status === "accepted" && order.scheduledFor! < new Date();
	return (
		<TouchableOpacity
			style={[styles.card, { backgroundColor: colors.surfaceLight, borderColor: overdue ? colors.warning : colors.borderLight }]}
			onPress={onPress}
			activeOpacity={0.8}
		>
			<View style={styles.row}>
				<Text style={[styles.when, { color: colors.textPrimaryLight }]}>{formatAppointment(order.scheduledFor!, timezone)}</Text>
				<OrderStatusBadge order={order} />
			</View>
			<Text style={{ color: colors.textPrimaryLight, fontSize: FontSize.md }} numberOfLines={1}>
				{order.clientName}
			</Text>
			<View style={styles.row}>
				<View style={styles.inline}>
					<Ionicons
						name={order.servicePlace === "at_client" ? "home-outline" : "storefront-outline"}
						size={14}
						color={colors.textSecondaryLight}
					/>
					<Text style={{ color: colors.textSecondaryLight, fontSize: FontSize.sm }}>
						{order.servicePlace === "at_client" ? "En casa del cliente" : "En el negocio"}
					</Text>
				</View>
				<Text style={{ color: colors.textPrimaryLight, fontWeight: FontWeight.bold }}>{formatMoney(order.total)}</Text>
			</View>
			{deposit && (
				<Text
					style={{
						fontSize: FontSize.xs,
						fontWeight: FontWeight.semibold,
						color: order.depositPaidAt ? colors.success : order.depositReportedAt ? colors.businessBg : colors.warning,
					}}
				>
					{deposit}
				</Text>
			)}
			{overdue && (
				<Text style={{ fontSize: FontSize.xs, color: colors.warning, fontWeight: FontWeight.semibold }}>
					La hora ya pasó: márcala como realizada o como inasistencia
				</Text>
			)}
		</TouchableOpacity>
	);
};

const styles = StyleSheet.create({
	header: { paddingHorizontal: Spacing.md, paddingBottom: Spacing.sm },
	title: { fontSize: FontSize.title, fontWeight: FontWeight.black },
	banner: {
		flexDirection: "row",
		alignItems: "center",
		gap: Spacing.sm,
		marginHorizontal: Spacing.md,
		marginBottom: Spacing.sm,
		padding: Spacing.sm,
		borderRadius: BorderRadius.md,
		borderWidth: 1,
	},
	segment: { flexDirection: "row", gap: Spacing.sm, paddingHorizontal: Spacing.md, paddingBottom: Spacing.sm },
	segmentButton: { flex: 1, alignItems: "center", paddingVertical: 8, borderRadius: BorderRadius.md, borderWidth: 1 },
	tabsWrap: { borderBottomWidth: StyleSheet.hairlineWidth },
	tabs: { paddingHorizontal: Spacing.sm },
	tabButton: {
		flexDirection: "row",
		alignItems: "center",
		gap: 6,
		paddingHorizontal: Spacing.md,
		paddingVertical: Spacing.sm + 2,
		borderBottomWidth: 2,
	},
	bubble: { minWidth: 20, height: 20, borderRadius: BorderRadius.full, alignItems: "center", justifyContent: "center", paddingHorizontal: 5 },
	bubbleText: { fontSize: FontSize.xs, fontWeight: FontWeight.bold },
	list: { paddingTop: Spacing.md, paddingBottom: 100, flexGrow: 1 },
	pad: { paddingHorizontal: Spacing.md, paddingBottom: Spacing.sm, gap: Spacing.sm },
	dayTitle: { fontSize: FontSize.md, fontWeight: FontWeight.bold },
	card: { marginHorizontal: Spacing.md, marginBottom: Spacing.sm + 2, padding: Spacing.md, borderRadius: BorderRadius.lg, borderWidth: 1, gap: 4 },
	row: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: Spacing.sm },
	inline: { flexDirection: "row", alignItems: "center", gap: 4 },
	when: { fontSize: FontSize.md, fontWeight: FontWeight.bold },
});
