import { useEffect, useState } from "react";
import { View, StyleSheet, FlatList, ActivityIndicator } from "react-native";
import { Text } from "@coco/shared/components/Typography";
import { useNavigation } from "@react-navigation/native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import type { BusinessActivityEntry } from "@coco/shared/core/entities";
import { useTheme } from "@coco/shared/hooks/useTheme";
import { useBusinessStaff } from "@coco/shared/hooks/supabase/useBusinessStaff";
import { BorderRadius, FontSize, FontWeight, Spacing } from "@coco/shared/config/theme";
import { EmptyState, ScreenHeader } from "@coco/shared/components";
import { formatDateTimeIn } from "@coco/shared/utils/calendar";

const STATUS_LABEL: Record<string, string> = {
	pending: "pendiente",
	accepted: "aceptado",
	ready: "listo",
	assigned: "asignado",
	delivered: "entregado",
	cancelled: "cancelado",
	completed: "completado",
};

const money = (v: unknown) => `$${Number(v ?? 0).toFixed(2)}`;

/** Texto de cada acción registrada por la base (business_activity.action). */
const describe = (e: BusinessActivityEntry): string => {
	const d = e.detail;
	switch (e.action) {
		case "order_status":
			return `Pedido ${STATUS_LABEL[d.from] ?? d.from} → ${STATUS_LABEL[d.to] ?? d.to}${d.reason ? ` (${d.reason})` : ""}`;
		case "deposit_confirmed": return "Confirmó el apartado de un pedido";
		case "refund_confirmed": return "Confirmó un reembolso";
		case "no_show": return "Registró una inasistencia";
		case "reschedule_proposed": return "Propuso otra hora para una cita";
		case "rescheduled": return "Reprogramó una cita";
		case "pin_released": return "Liberó el NIP de entrega";
		case "price_changed": return `Cambió el precio de ${d.product ?? "un producto"}: ${money(d.from)} → ${money(d.to)}`;
		case "business_opened": return "Abrió el negocio";
		case "business_closed": return "Cerró el negocio";
		case "hours_changed": return "Cambió el horario";
		case "driver_invited": return `Invitó al repartidor ${d.driver ?? ""}`;
		case "driver_removed": return `Quitó al repartidor ${d.driver ?? ""}`;
		case "staff_invited": return `Invitó a ${d.staff ?? "un trabajador"}`;
		case "staff_joined": return `${d.staff ?? "Un trabajador"} aceptó unirse`;
		case "staff_removed": return `Quitó a ${d.staff ?? "un trabajador"}`;
		case "staff_left": return `${d.staff ?? "Un trabajador"} salió del equipo`;
		case "staff_access_changed": return `Cambió los permisos de ${d.staff ?? "un trabajador"}`;
		case "product_sold_out": return `Cambió disponibilidad de ${d.product ?? "un producto"}`;
		case "table_charged": return `Cobró la mesa ${d.table}: ${money(d.total)} (${d.method === "cash" ? "efectivo" : "terminal"})`;
		case "table_item_removed": return `Quitó ${d.item ?? "un platillo"} de la mesa ${d.table}`;
		case "table_cancelled": return `Cerró sin cobrar la mesa ${d.table}`;
		default: return e.action;
	}
};

export const StaffActivityScreen = () => {
	const { colors } = useTheme();
	const navigation = useNavigation();
	const insets = useSafeAreaInsets();
	const { fetchActivity } = useBusinessStaff();
	const [items, setItems] = useState<BusinessActivityEntry[] | null>(null);
	const [failed, setFailed] = useState(false);

	useEffect(() => {
		fetchActivity().then(setItems).catch(() => setFailed(true));
	}, [fetchActivity]);

	return (
		<View style={[styles.container, { backgroundColor: colors.backgroundLight }]}>
			<View style={{ borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: colors.borderLight }}>
				<ScreenHeader step title="Actividad del equipo" onBack={() => navigation.goBack()} fontSizeTitle={FontSize.xl} />
			</View>
			{failed ? (
				<Text style={[styles.state, { color: colors.error }]}>No se pudo cargar la actividad.</Text>
			) : items === null ? (
				<ActivityIndicator style={styles.state} color={colors.businessBg} />
			) : (
				<FlatList
					data={items}
					keyExtractor={(e) => e.id}
					contentContainerStyle={[styles.list, { paddingBottom: insets.bottom + Spacing.lg }]}
					renderItem={({ item }) => (
						<View style={[styles.row, { backgroundColor: colors.inputBg, borderColor: colors.borderLight }]}>
							<Text style={{ color: colors.textPrimaryLight, fontWeight: FontWeight.semibold }}>{item.actorName}</Text>
							<Text style={{ color: colors.textPrimaryLight }}>{describe(item)}</Text>
							<Text style={{ color: colors.textSecondaryLight, fontSize: FontSize.xs }}>
								{formatDateTimeIn(item.createdAt, { day: "numeric", month: "numeric", year: "numeric" })}
							</Text>
						</View>
					)}
					ListEmptyComponent={
						<EmptyState
							isFiltering={false}
							colors={colors}
							title="Sin actividad todavía"
							description="Aquí verás quién hizo cada acción: pedidos, precios, abrir y cerrar, equipo."
						/>
					}
				/>
			)}
		</View>
	);
};

const styles = StyleSheet.create({
	container: { flex: 1 },
	list: { padding: Spacing.md, gap: Spacing.sm },
	state: { marginTop: Spacing.xl, textAlign: "center" },
	row: { padding: Spacing.md, borderRadius: BorderRadius.lg, borderWidth: 1, gap: 2 },
});
