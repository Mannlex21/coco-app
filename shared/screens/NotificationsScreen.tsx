import { View, Text, Switch, StyleSheet } from "react-native";
import { useTheme } from "@coco/shared/hooks/useTheme";
import { useRoleColor } from "@coco/shared/hooks/useRoleColor";
import { FontSize, FontWeight, Spacing } from "@coco/shared/config/theme";
import { ScreenHeader } from "@coco/shared/components";
import { useUser } from "@coco/shared/hooks";
import { useDialog } from "@coco/shared/providers";

interface NotificationOption {
	key: string;
	label: string;
	hint: string;
}

// Claves = tipo de aviso que manda el servidor (data.type).
const BUSINESS_OPTIONS: NotificationOption[] = [
	{
		key: "new_order",
		label: "Pedidos nuevos",
		hint: "Cuando un cliente hace un pedido.",
	},
	{
		key: "order_reminder",
		label: "Recordatorios",
		hint: "Si un pedido lleva tiempo sin aceptarse.",
	},
	{
		key: "order_expired",
		label: "Pedidos vencidos",
		hint: "Cuando un pedido caduca sin respuesta.",
	},
	{
		key: "order_cancelled",
		label: "Pedidos cancelados",
		hint: "Cuando un cliente cancela su pedido.",
	},
	{
		key: "order_in_transit",
		label: "Pedidos en camino",
		hint: "Cuando el repartidor sale a entregar.",
	},
	{
		key: "order_delivered",
		label: "Pedidos entregados",
		hint: "Cuando el repartidor confirma la entrega.",
	},
	{
		key: "driver_accepted",
		label: "Repartidores nuevos",
		hint: "Cuando un repartidor acepta tu invitación.",
	},
	{
		key: "driver_left",
		label: "Repartidores que se van",
		hint: "Cuando un repartidor rechaza tu invitación o se sale de tu equipo.",
	},
	{
		key: "business_status",
		label: "Estado de tu negocio",
		hint: "Cuando aprobamos, suspendemos o desactivamos tu negocio.",
	},
];

const DRIVER_OPTIONS: NotificationOption[] = [
	{
		key: "order_offer",
		label: "Pedidos disponibles",
		hint: "Cuando un negocio ofrece un pedido a repartidores independientes.",
	},
	{
		key: "order_assigned",
		label: "Pedidos asignados",
		hint: "Cuando un negocio te asigna un pedido.",
	},
	{
		key: "order_unassigned",
		label: "Pedidos quitados o cancelados",
		hint: "Cuando el negocio te quita o cancela un pedido asignado.",
	},
	{
		key: "driver_invitation",
		label: "Invitaciones",
		hint: "Cuando un negocio te invita a ser su repartidor.",
	},
	{
		key: "link_updated",
		label: "Cambios de tu negocio",
		hint: "Cuando un negocio te pausa, te reactiva o cambia tu horario o tu límite de pedidos.",
	},
	{
		key: "counteroffer_rejected",
		label: "Contraofertas rechazadas",
		hint: "Cuando un cliente no acepta la tarifa que propusiste en un mandado.",
	},
	{
		key: "settlement_reviewed",
		label: "Revisión de tu pago",
		hint: "Cuando aprobamos o rechazamos tu comprobante del corte semanal.",
	},
];

export const NotificationsScreen = ({ navigation }: any) => {
	const { colors } = useTheme();
	const accent = useRoleColor();
	const { showDialog } = useDialog();
	const { userData, updateNotificationPrefs } = useUser();
	const prefs = userData?.notificationPrefs ?? {};
	const options =
		userData?.role === "driver" ? DRIVER_OPTIONS : BUSINESS_OPTIONS;

	const toggle = async (key: string, value: boolean) => {
		try {
			await updateNotificationPrefs({ ...prefs, [key]: value });
		} catch {
			showDialog({
				title: "Error",
				message: "No se pudo guardar el cambio.",
				intent: "error",
			});
		}
	};

	return (
		<View style={{ flex: 1, backgroundColor: colors.backgroundLight }}>
			<ScreenHeader
				title="Notificaciones"
				onBack={() => navigation.goBack()}
				fontSizeTitle={FontSize.xl}
			/>
			<View style={styles.content}>
				{options.map((o) => (
					<View
						key={o.key}
						style={[
							styles.row,
							{ borderBottomColor: colors.borderLight },
						]}
					>
						<View style={{ flex: 1 }}>
							<Text
								style={[
									styles.label,
									{ color: colors.textPrimaryLight },
								]}
							>
								{o.label}
							</Text>
							<Text
								style={[
									styles.hint,
									{ color: colors.textSecondaryLight },
								]}
							>
								{o.hint}
							</Text>
						</View>
						<Switch
							value={prefs[o.key] ?? true}
							onValueChange={(v) => toggle(o.key, v)}
							trackColor={{
								false: colors.borderLight,
								true: accent,
							}}
						/>
					</View>
				))}
			</View>
		</View>
	);
};

const styles = StyleSheet.create({
	content: { padding: Spacing.md },
	row: {
		flexDirection: "row",
		alignItems: "center",
		gap: Spacing.md,
		paddingVertical: Spacing.md,
		borderBottomWidth: StyleSheet.hairlineWidth,
	},
	label: { fontSize: FontSize.md, fontWeight: FontWeight.medium },
	hint: { fontSize: FontSize.sm, marginTop: 2 },
});
