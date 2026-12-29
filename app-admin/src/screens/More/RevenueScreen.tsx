import React, { useMemo, useState } from "react";
import { StyleSheet, View } from "react-native";
import { Text } from "@coco/shared/components/Typography";
import { FontSize, FontWeight, Spacing } from "@coco/shared/config/theme";
import { useTheme } from "@coco/shared/hooks/useTheme";
import { getRevenue } from "@/api/admin";
import { useAdminData } from "@/hooks/useAdminData";
import { Body, Card, ErrorState, FilterTabs, InfoLine, ListSearch, Loading, matches, Row, SectionTitle, StackScreen, StatTile } from "@/components/ui";
import { isoDay, money, num } from "@/utils/format";
import { countOf } from "@coco/shared/utils/plural";

type Period = "today" | "week" | "month" | "last_month";

const PERIODS: { value: Period; label: string }[] = [
	{ value: "today", label: "Hoy" },
	{ value: "week", label: "Esta semana" },
	{ value: "month", label: "Este mes" },
	{ value: "last_month", label: "Mes pasado" },
];

const rangeOf = (p: Period): [string, string] => {
	const now = new Date();
	if (p === "today") return [isoDay(now), isoDay(now)];
	if (p === "week") {
		// Semana de lunes a hoy.
		const monday = new Date(now);
		monday.setDate(now.getDate() - ((now.getDay() + 6) % 7));
		return [isoDay(monday), isoDay(now)];
	}
	if (p === "month") return [isoDay(new Date(now.getFullYear(), now.getMonth(), 1)), isoDay(now)];
	return [
		isoDay(new Date(now.getFullYear(), now.getMonth() - 1, 1)),
		isoDay(new Date(now.getFullYear(), now.getMonth(), 0)),
	];
};

export const RevenueScreen = ({ navigation }: any) => {
	const { colors } = useTheme();
	const [period, setPeriod] = useState<Period>("month");
	const [from, to] = useMemo(() => rangeOf(period), [period]);
	const [query, setQuery] = useState("");
	const { data, loading, error, refreshing, refresh, reload } = useAdminData(() => getRevenue(from, to), [from, to]);

	const services = (data?.services ?? []).filter((s) => matches(query, s.business_name));

	return (
		<StackScreen title="Ingresos" onBack={navigation.goBack}>
			<FilterTabs value={period} onChange={setPeriod} options={PERIODS} />
			{loading ? (
				<Loading />
			) : error || !data ? (
				<ErrorState message={error ?? ""} onRetry={reload} />
			) : (
				<Body refreshing={refreshing} onRefresh={refresh}>
					<View style={styles.grid}>
						<StatTile label="Cuotas por pedido" value={money(data.fees_total)} icon="receipt-outline" tone="success" />
						<StatTile label="Comisión de citas" value={money(data.commission_total)} icon="calendar-outline" tone="success" />
						<StatTile label="Envíos gratis abonados" value={money(data.shipping_credits_total)} icon="gift-outline" tone="warning" hint="Se descuenta del corte de los negocios" />
						<StatTile label="Ventas entregadas" value={money(data.sales_total)} icon="cash-outline" hint={countOf(data.orders_delivered, "pedido")} />
					</View>

					<Card>
						<InfoLine label="Ingreso estimado de la plataforma" value={money(data.fees_total + data.commission_total - data.shipping_credits_total)} strong />
						<Text style={[styles.hint, { color: colors.textSecondaryLight }]}>
							Cuotas por pedido y comisiones de citas, menos los envíos gratis que Coco abonó a negocios. No incluye las comisiones de mandados a repartidores. Es una referencia: el cobro a negocios se registra al recibir su pago.
						</Text>
					</Card>

					<SectionTitle>Citas por negocio</SectionTitle>
					<ListSearch value={query} onChange={setQuery} placeholder="Buscar negocio" count={data.services.length} />
					<Card style={styles.flush}>
						{data.services.length === 0 ? (
							<Text style={[styles.empty, { color: colors.textSecondaryLight }]}>No hubo comisiones por citas en este periodo.</Text>
						) : services.length === 0 ? (
							<Text style={[styles.empty, { color: colors.textSecondaryLight }]}>Sin coincidencias.</Text>
						) : (
							services.map((s, i) => (
								<Row
									key={s.business_id}
									last={i === services.length - 1}
									title={s.business_name}
									subtitle={`${countOf(s.appointments, "cita")} · apartados ${money(s.deposits)}`}
									onPress={() => navigation.navigate("BusinessDetail", { id: s.business_id })}
									right={<Text style={[styles.amount, { color: colors.success }]}>{money(s.commission)}</Text>}
								/>
							))
						)}
					</Card>
				</Body>
			)}
		</StackScreen>
	);
};

const styles = StyleSheet.create({
	grid: { flexDirection: "row", flexWrap: "wrap", gap: Spacing.sm },
	flush: { paddingVertical: 0, gap: 0 },
	hint: { fontSize: FontSize.sm },
	empty: { fontSize: FontSize.md, paddingVertical: Spacing.md },
	amount: { fontSize: FontSize.md, fontWeight: FontWeight.bold },
});
