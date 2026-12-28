import { DashboardHeader } from "@/screens/Dashboard/components";
import { PAGE, PageColumn, PageTitle } from "@coco/shared/components/WideLayout";
import { useIsWide } from "@coco/shared/hooks/useIsTablet";
import { useTabBarClearance } from "@coco/shared/hooks/useTabBarClearance";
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
import { addDays, dayKey, dayKeyIn, formatLongDate, todayIn } from "@coco/shared/utils/calendar";
import { useBusinessTimezone } from "@/hooks/useBusinessTimezone";
import { BlockButton, BlockList, useServiceBlocks } from "@/screens/Orders/components/AgendaBlocks";
import { OrderStatusBadge } from "@/screens/Orders/components/OrderStatusBadge";
import {
	AGENDA_TABS,
	EMPTY_AGENDA,
	agendaMatches,
	formatDeposit,
	isScheduled,
	type AgendaTab,
} from "@/screens/Orders/agendaUi";
import { formatAppointment, formatMoney } from "@/screens/Orders/orderUi";

/** Fila de la lista: una cita o un encargo, o (en el calendario) la fecha, los apartados y el aviso de día vacío. */
interface Row {
	id: string;
	order?: Order;
}

/** Agenda de citas y encargos: calendario, próximos (rango de días ajustable), historial y casos especiales. */
export const AgendaScreen = () => {
	const navigation = useNavigation<any>();
	const insets = useSafeAreaInsets();
	const { colors } = useTheme();
	const tabClearance = useTabBarClearance();
	const business = useAppStore((s) => s.activeBusiness);
	const { orders, loadings, onRefresh } = useOrders();
	const settings = usePlatformSettings("service_");
	const minDeposit = settings?.service_min_deposit ?? 0;
	// Apartado y horarios son solo de las citas: un negocio con puros encargos no los ve.
	const hasService = !!business?.fulfillmentModes.includes("service");
	const needsDeposit = hasService && !!business && business.depositAmount < minDeposit;
	const [tab, setTab] = useState<AgendaTab>("upcoming");
	const [days, setDays] = useState(7);
	const wide = useIsWide();
	const timezone = useBusinessTimezone();
	// El calendario trabaja con el día en la zona del negocio, no en la del teléfono.
	const [day, setDay] = useState<Date>(() => todayIn(timezone));
	const appointments = useMemo(() => orders.filter(isScheduled), [orders]);
	const { blocks, reload } = useServiceBlocks(business?.id, loadings.refresh);
	// Punto en los días con al menos una cita: las de la app y las apartadas por fuera.
	const marked = useMemo(
		() =>
			new Set(
				[
					...appointments.filter((o) => o.status !== "cancelled").map((o) => o.scheduledFor!),
					...blocks.map((b) => b.startsAt),
				].map((at) => dayKeyIn(at, timezone)),
			),
		[appointments, blocks, timezone],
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

	// Sin apartado mínimo los clientes no pueden agendar, así que no hay horario que proteger.
	const protects = hasService && !!business && !needsDeposit;
	const shownBlocks = protects
		? blocks.filter((b) =>
				tab === "calendar"
					? dayKeyIn(b.startsAt, timezone) === dayKey(day)
					: tab === "upcoming" && b.startsAt >= new Date() && b.startsAt <= addDays(new Date(), days),
			)
		: [];
	const blockList = <BlockList blocks={shownBlocks} timezone={timezone} reload={reload} />;

	// En el calendario la fecha y «Apartar horario» son la primera fila, que se queda fija arriba al desplazar.
	const rows: Row[] = visible.map((order) => ({ id: order.id, order }));
	if (tab === "calendar") {
		if (rows.length === 0 && shownBlocks.length === 0) rows.push({ id: "empty" });
		rows.unshift({ id: "day" }, { id: "blocks" });
	}

	const empty = (
		<EmptyState
			isFiltering={false}
			colors={colors}
			title={EMPTY_AGENDA[tab].title}
			description={EMPTY_AGENDA[tab].description}
		/>
	);

	const header = (
		<View>
			{/* En pantalla ancha el negocio y la campana están en la barra de arriba (TopNav). */}
			{wide ? <PageTitle title="Agenda" /> : <DashboardHeader label="Agenda" />}
			{needsDeposit && (
				<TouchableOpacity
					style={[styles.banner, { backgroundColor: colors.warningLight, borderColor: colors.warning }]}
					onPress={() => navigation.navigate("DepositSettings", { businessId: business?.id })}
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

	return (
		<View style={{ flex: 1, backgroundColor: colors.backgroundLight }}>
			<PageColumn max={PAGE.split}>
			{header}
			<View style={[styles.tabsWrap, { borderBottomColor: colors.borderLight }]}>
				<ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.tabs}>
					{AGENDA_TABS.filter((t) => hasService || t.id !== "noShow").map((t) => {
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
				// Cada pestaña su lista: la fila fija del calendario no se arrastra a las otras.
				key={tab}
				data={rows}
				keyExtractor={(row) => row.id}
				// El índice 0 es el calendario (encabezado); el 1, la fila de la fecha.
				stickyHeaderIndices={tab === "calendar" ? [1] : undefined}
				contentContainerStyle={[styles.list, { paddingBottom: tabClearance }]}
				refreshControl={<RefreshControl refreshing={loadings.refresh} onRefresh={onRefresh} colors={[colors.businessBg]} />}
				ListHeaderComponent={
					tab === "calendar" ? (
						<View style={styles.pad}>
							<MonthCalendar selected={day} onSelect={setDay} marked={marked} />
						</View>
					) : tab === "upcoming" ? (
						<>
							<View style={styles.pad}>
								<NumberStepper
									label="Mostrar próximos (días)"
									description="Incluye lo que está por confirmar y lo que falta por cerrar."
									value={days}
									min={1}
									max={60}
									onChange={setDays}
								/>
							</View>
							{blockList}
						</>
					) : undefined
				}
				renderItem={({ item }) => {
					if (item.id === "day") {
						return (
							<View style={[styles.pad, { backgroundColor: colors.backgroundLight }]}>
								<Text style={[styles.dayTitle, { color: colors.textPrimaryLight }]}>{formatLongDate(day)}</Text>
								{protects && <BlockButton business={business} timezone={timezone} day={day} reload={reload} />}
							</View>
						);
					}
					if (item.id === "blocks") return blockList;
					if (!item.order) return empty;
					const { id } = item.order;
					return <AppointmentCard order={item.order} onPress={() => navigation.navigate("OrderDetail", { orderId: id })} />;
				}}
				ListEmptyComponent={empty}
			/>
			</PageColumn>
		</View>
	);
};

const AppointmentCard = ({ order, onPress }: { order: Order; onPress: () => void }) => {
	const { colors } = useTheme();
	const timezone = useBusinessTimezone();
	const deposit = formatDeposit(order, timezone);
	const overdue = (order.status === "accepted" || order.status === "ready") && order.scheduledFor! < new Date();
	const isService = order.fulfillment === "service";
	const [icon, place] = !isService
		? order.fulfillment === "delivery"
			? (["bicycle-outline", "Encargo a domicilio"] as const)
			: (["bag-handle-outline", "Encargo para recoger"] as const)
		: order.servicePlace === "at_client"
			? (["home-outline", "Visita a domicilio"] as const)
			: (["storefront-outline", "En el negocio"] as const);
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
					<Ionicons name={icon} size={14} color={colors.textSecondaryLight} />
					<Text style={{ color: colors.textSecondaryLight, fontSize: FontSize.sm }}>{place}</Text>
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
					{isService ? "La hora ya pasó: márcala como realizada o como inasistencia" : "La fecha ya pasó: entrégalo o avisa al cliente"}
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
	list: { paddingTop: Spacing.md, flexGrow: 1 },
	pad: { paddingHorizontal: Spacing.md, paddingBottom: Spacing.sm, gap: Spacing.sm },
	dayTitle: { fontSize: FontSize.md, fontWeight: FontWeight.bold },
	card: { marginHorizontal: Spacing.md, marginBottom: Spacing.sm + 2, padding: Spacing.md, borderRadius: BorderRadius.lg, borderWidth: 1, gap: 4 },
	row: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: Spacing.sm },
	inline: { flexDirection: "row", alignItems: "center", gap: 4 },
	when: { fontSize: FontSize.md, fontWeight: FontWeight.bold },
});
