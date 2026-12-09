import React from "react";
import { StyleSheet, View } from "react-native";
import { useNavigation } from "@react-navigation/native";
import { useAppStore } from "@coco/shared/hooks/useAppStore";
import { Spacing } from "@coco/shared/config/theme";
import { getDashboard } from "@/api/admin";
import { useAdminData } from "@/hooks/useAdminData";
import { Body, Card, ErrorState, Loading, Row, SectionTitle, StatTile, TabScreen, TAB_BAR_SPACE } from "@/components/ui";
import { money, num } from "@/utils/format";
import { Ionicons } from "@expo/vector-icons";
import { useTheme } from "@coco/shared/hooks/useTheme";
import { plural } from "@coco/shared/utils/plural";

export const DashboardScreen = () => {
	const navigation = useNavigation<any>();
	const { colors } = useTheme();
	const user = useAppStore((s) => s.user);
	const { data: d, loading, refreshing, error, refresh, reload } = useAdminData(getDashboard, []);

	const firstName = user?.name?.split(" ")[0];
	const attention = d
		? [
				{ n: d.businesses_pending, one: "negocio espera aprobación", many: "negocios esperan aprobación", icon: "storefront-outline" as const },
				{ n: d.reports_open, one: "reporte de cita abierto", many: "reportes de citas abiertos", icon: "alert-circle-outline" as const },
			].filter((a) => a.n > 0)
		: [];

	return (
		<TabScreen title="Resumen" subtitle={firstName ? `Hola, ${firstName}` : undefined}>
			{loading ? (
				<Loading />
			) : error || !d ? (
				<ErrorState message={error ?? ""} onRetry={reload} />
			) : (
				<Body refreshing={refreshing} onRefresh={refresh} bottomSpace={TAB_BAR_SPACE}>
					{attention.length > 0 && (
						<>
							<SectionTitle>Requiere tu atención</SectionTitle>
							<Card style={styles.flush}>
								{attention.map((a, i) => (
									<Row
										key={a.many}
										title={`${a.n} ${plural(a.n, a.one, a.many)}`}
										leading={<Ionicons name={a.icon} size={22} color={colors.warning} />}
										onPress={() => navigation.navigate("Pendientes")}
										last={i === attention.length - 1}
									/>
								))}
							</Card>
						</>
					)}

					<SectionTitle>Operación de hoy</SectionTitle>
					<View style={styles.grid}>
						<StatTile label="Pedidos hoy" value={num(d.orders_today)} icon="receipt-outline" onPress={() => navigation.navigate("Orders")} />
						<StatTile label="En curso ahora" value={num(d.orders_active)} icon="bicycle-outline" tone="info" onPress={() => navigation.navigate("Orders", { status: "active" })} />
						<StatTile label="Repartidores en línea" value={num(d.drivers_online)} icon="radio-outline" tone="success" hint={`de ${num(d.drivers)} registrados`} />
						<StatTile label="Cuentas suspendidas" value={num(d.users_suspended)} icon="ban-outline" tone={d.users_suspended > 0 ? "error" : undefined} />
					</View>

					<SectionTitle>Últimos 7 días</SectionTitle>
					<View style={styles.grid}>
						<StatTile label="Pedidos" value={num(d.orders_7d)} icon="stats-chart-outline" hint={`${num(d.delivered_7d)} entregados`} />
						<StatTile label="Ventas entregadas" value={money(d.gmv_7d)} icon="cash-outline" />
						<StatTile label="Comisiones" value={money(d.fees_7d)} icon="wallet-outline" tone="success" onPress={() => navigation.navigate("Revenue")} />
					</View>

					<SectionTitle>Plataforma</SectionTitle>
					<View style={styles.grid}>
						<StatTile label="Negocios activos" value={num(d.businesses_active)} icon="storefront-outline" hint={`${num(d.businesses_suspended)} suspendidos`} onPress={() => navigation.navigate("Negocios")} />
						<StatTile label="Clientes" value={num(d.clients)} icon="people-outline" onPress={() => navigation.navigate("Usuarios")} />
						<StatTile label="Adeudo de negocios" value={money(d.debt_total)} icon="alert-circle-outline" tone={d.debt_total > 0 ? "warning" : undefined} hint={`${num(d.businesses_in_debt)} con adeudo`} />
					</View>
				</Body>
			)}
		</TabScreen>
	);
};

const styles = StyleSheet.create({
	grid: { flexDirection: "row", flexWrap: "wrap", gap: Spacing.sm },
	flush: { paddingVertical: 0, gap: 0 },
});
