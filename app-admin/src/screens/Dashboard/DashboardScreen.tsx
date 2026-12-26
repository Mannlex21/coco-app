import { useBootPending } from "@coco/shared/hooks/useBootPending";
import React from "react";
import { StyleSheet, useWindowDimensions, View } from "react-native";
import { useNavigation } from "@react-navigation/native";
import { useAppStore } from "@coco/shared/hooks/useAppStore";
import { useFirstLoad } from "@coco/shared/hooks/useLoaderGate";
import { Spacing } from "@coco/shared/config/theme";
import { getDashboard } from "@/api/admin";
import { useAdminData } from "@/hooks/useAdminData";
import { Body, Card, ErrorState, Loading, Row, SectionTitle, StatTile, TabScreen } from "@/components/ui";
import { useTabBarClearance } from "@coco/shared/hooks/useTabBarClearance";
import { money, num } from "@/utils/format";
import { Ionicons } from "@expo/vector-icons";
import { useTheme } from "@coco/shared/hooks/useTheme";
import { plural } from "@coco/shared/utils/plural";
import { useIsTablet } from "@coco/shared/hooks/useIsTablet";

/** Ancho mínimo para poner las secciones una junto a otra. */
const MIN_WIDE = 900;

export const DashboardScreen = () => {
	const tabBarSpace = useTabBarClearance();
	const navigation = useNavigation<any>();
	const { colors } = useTheme();
	const isTablet = useIsTablet();
	const { width } = useWindowDimensions();
	const wide = isTablet && width >= MIN_WIDE;
	const user = useAppStore((s) => s.user);
	const { data: d, loading, refreshing, error, refresh, reload } = useAdminData(getDashboard, []);
	// Primera carga tras entrar: el loader de Coco (no el indicador genérico) hasta que llegue el resumen.
	const firstLoad = useFirstLoad(loading);
	useBootPending(firstLoad);

	// Cada acceso lleva a su pantalla ya filtrada; `nonce` fuerza a reaplicar el filtro aunque sea el mismo.
	const go = (screen: string, params: object = {}) => navigation.navigate(screen, { ...params, nonce: Date.now() });
	const firstName = user?.name?.split(" ")[0];
	const attention = d
		? [
				{ n: d.businesses_pending, one: "negocio espera aprobación", many: "negocios esperan aprobación", icon: "storefront-outline" as const, section: "businesses" },
				{ n: d.reports_open, one: "reporte de reembolso abierto", many: "reportes de reembolso abiertos", icon: "alert-circle-outline" as const, section: "reports" },
				{ n: d.client_reports_open, one: "inasistencia de cliente por revisar", many: "inasistencias de clientes por revisar", icon: "person-remove-outline" as const, section: "noshows" },
				{ n: d.content_reports_open, one: "reporte de contenido por revisar", many: "reportes de contenido por revisar", icon: "flag-outline" as const, section: "content" },
				{ n: d.review_reports_open, one: "reseña reportada por revisar", many: "reseñas reportadas por revisar", icon: "star-outline" as const, section: "reviews" },
			].filter((a) => a.n > 0)
		: [];

	return (
		<TabScreen title="Resumen" label={firstName ? `¡Hola, ${firstName}!` : undefined}>
			{loading ? (
				<Loading />
			) : error || !d ? (
				<ErrorState message={error ?? ""} onRetry={reload} />
			) : (
				<Body refreshing={refreshing} onRefresh={refresh} bottomSpace={tabBarSpace}>
					{attention.length > 0 && (
						<>
							<SectionTitle>Requiere tu atención</SectionTitle>
							<Card style={styles.flush}>
								{attention.map((a, i) => (
									<Row
										key={a.many}
										title={`${a.n} ${plural(a.n, a.one, a.many)}`}
										leading={<Ionicons name={a.icon} size={22} color={colors.warning} />}
										onPress={() => navigation.navigate("Pendientes", { section: a.section, nonce: Date.now() })}
										last={i === attention.length - 1}
									/>
								))}
							</Card>
						</>
					)}

					<View style={wide ? styles.columns : styles.stack}>
						<View style={wide ? styles.column : styles.stack}>
							<SectionTitle>Operación de hoy</SectionTitle>
						<View style={styles.grid}>
							<StatTile label="Pedidos hoy" value={num(d.orders_today)} icon="receipt-outline" onPress={() => go("Orders", { status: null })} />
							<StatTile label="En curso ahora" value={num(d.orders_active)} icon="bicycle-outline" tone="info" onPress={() => go("Orders", { status: "active" })} />
							<StatTile label="Repartidores en línea" value={num(d.drivers_online)} icon="radio-outline" tone="success" hint={`de ${num(d.drivers)} registrados`} onPress={() => go("Usuarios", { filter: "driver" })} />
							<StatTile label="Cuentas suspendidas" value={num(d.users_suspended)} icon="ban-outline" tone={d.users_suspended > 0 ? "error" : undefined} onPress={() => go("Usuarios", { filter: "suspended" })} />
						</View>
						</View>
						<View style={wide ? styles.column : styles.stack}>
							<SectionTitle>Últimos 7 días</SectionTitle>
						<View style={styles.grid}>
							<StatTile label="Pedidos" value={num(d.orders_7d)} icon="stats-chart-outline" hint={`${num(d.delivered_7d)} entregados`} onPress={() => go("Orders", { status: null })} />
							<StatTile label="Ventas entregadas" value={money(d.gmv_7d)} icon="cash-outline" onPress={() => go("Orders", { status: "delivered" })} />
							<StatTile label="Comisiones" value={money(d.fees_7d)} icon="wallet-outline" tone="success" onPress={() => navigation.navigate("Revenue")} />
						</View>
						</View>
						<View style={wide ? styles.column : styles.stack}>
							<SectionTitle>Plataforma</SectionTitle>
						<View style={styles.grid}>
							<StatTile label="Negocios activos" value={num(d.businesses_active)} icon="storefront-outline" hint={`${num(d.businesses_suspended)} suspendidos`} onPress={() => go("Negocios", { status: "active" })} />
							<StatTile label="Clientes" value={num(d.clients)} icon="people-outline" onPress={() => go("Usuarios", { filter: "client" })} />
							<StatTile label="Adeudo de negocios" value={money(d.debt_total)} icon="alert-circle-outline" tone={d.debt_total > 0 ? "warning" : undefined} hint={`${num(d.businesses_in_debt)} con adeudo`} onPress={() => go("Negocios", { status: null, sort: "debt" })} />
						</View>
						</View>
					</View>
				</Body>
			)}
		</TabScreen>
	);
};

const styles = StyleSheet.create({
	grid: { flexDirection: "row", flexWrap: "wrap", gap: Spacing.sm },
	flush: { paddingVertical: 0, gap: 0 },
	stack: { gap: Spacing.md },
	columns: { flexDirection: "row", alignItems: "flex-start", gap: Spacing.md },
	column: { flex: 1, gap: Spacing.md },
});
