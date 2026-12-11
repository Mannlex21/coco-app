import { useState } from "react";
import {
	View,
	Switch,
	StyleSheet,
	ScrollView,
	TouchableOpacity,
} from "react-native";
import { Text } from "@coco/shared/components/Typography";
import { useTheme } from "@coco/shared/hooks/useTheme";
import { useRoleColor } from "@coco/shared/hooks/useRoleColor";
import { FontSize, FontWeight, Spacing } from "@coco/shared/config/theme";
import { ScreenHeader } from "@coco/shared/components";
import { useUser } from "@coco/shared/hooks";
import { useAppStore } from "@coco/shared/hooks/useAppStore";
import { useDialog } from "@coco/shared/providers";
import { useSupabaseContext } from "@coco/shared/providers/SupabaseContext";

interface NotificationOption {
	key: string;
	label: string;
	hint: string;
}

// Claves = tipo de aviso que manda el servidor (data.type); cada tipo que el servidor manda a un rol
// tiene aquí su interruptor. Siempre activos A PROPÓSITO (sin interruptor): avisos de cuenta, seguridad
// y equipo que no se deben poder silenciar — account_status, client_warning, business_warning,
// staff_invitation, staff_joined, staff_left, staff_removed, staff_status — y el aviso de prueba (test).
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
		key: "no_driver",
		label: "Sin repartidor disponible",
		hint: "Cuando aceptas un pedido y ningún repartidor lo puede llevar.",
	},
	{
		key: "order_taken",
		label: "Pedido tomado",
		hint: "Cuando un repartidor independiente toma tu pedido.",
	},
	{
		key: "order_released",
		label: "Pedido soltado",
		hint: "Cuando un repartidor suelta un pedido que le habías asignado.",
	},
	{
		key: "order_incident",
		label: "Incidencias de entrega",
		hint: "Cuando un repartidor reporta un problema con un pedido.",
	},
	{
		key: "deposit_expired",
		label: "Citas liberadas",
		hint: "Cuando una cita se cancela porque no se pagó el apartado a tiempo.",
	},
	{
		key: "strike_warning",
		label: "Citas sin confirmar",
		hint: "Aviso cuando una cita vence sin que la confirmes (y antes de una suspensión).",
	},
	{
		key: "deposit_reported",
		label: "Apartado avisado por el cliente",
		hint: "Cuando un cliente dice que ya depositó su apartado y debes confirmarlo.",
	},
	{
		key: "reschedule_accepted",
		label: "Respuesta a un nuevo horario",
		hint: "Cuando el cliente acepta el horario que le propusiste.",
	},
	{
		key: "refund_pending",
		label: "Apartados por devolver",
		hint: "Cuando cancelan una cita con apartado pagado y debes devolverlo con comprobante.",
	},
	{
		key: "service_report",
		label: "Reportes de clientes",
		hint: "Cuando un cliente reporta una devolución y cuando el administrador lo resuelve.",
	},
	{
		key: "client_report",
		label: "Reportes de inasistencia revisados",
		hint: "Cuando el administrador revisa un reporte tuyo de un cliente que no asistió.",
	},
	{
		key: "business_status",
		label: "Estado de tu negocio",
		hint: "Cuando aprobamos, suspendemos o desactivamos tu negocio.",
	},
];

const CLIENT_OPTIONS: NotificationOption[] = [
	{
		key: "order_confirmed",
		label: "Pedidos y citas confirmados",
		hint: "Cuando el negocio acepta tu pedido o confirma tu cita.",
	},
	{
		key: "order_in_transit",
		label: "Pedido en camino",
		hint: "Cuando el repartidor sale a entregar.",
	},
	{
		key: "order_delivered",
		label: "Pedido entregado",
		hint: "Cuando se confirma la entrega.",
	},
	{
		key: "order_cancelled_by_business",
		label: "Cancelaciones del negocio",
		hint: "Cuando el negocio cancela tu pedido o tu cita.",
	},
	{
		key: "order_expired_client",
		label: "Pedidos sin respuesta",
		hint: "Cuando el negocio no responde a tiempo y tu pedido o tu cita se cancela.",
	},
	{
		key: "pin_released",
		label: "Entrega sin código",
		hint: "Cuando el negocio libera el código de entrega de tu pedido.",
	},
	{
		key: "order_taken",
		label: "Mandado tomado",
		hint: "Cuando un repartidor toma tu mandado.",
	},
	{
		key: "order_rescheduled",
		label: "Cambios de fecha",
		hint: "Cuando el negocio cambia la fecha de tu cita.",
	},
	{
		key: "reschedule_proposed",
		label: "Nuevo horario propuesto",
		hint: "Cuando el negocio te propone otro horario para tu cita y debes responder.",
	},
	{
		key: "deposit_received",
		label: "Apartado recibido",
		hint: "Cuando el negocio confirma que recibió tu apartado.",
	},
	{
		key: "deposit_expired",
		label: "Cita liberada",
		hint: "Cuando tu cita se cancela porque no se pagó el apartado a tiempo.",
	},
	{
		key: "refund_done",
		label: "Apartado devuelto",
		hint: "Cuando el negocio marca que te devolvió tu apartado.",
	},
	{
		key: "report_resolved",
		label: "Reportes revisados",
		hint: "Cuando el administrador resuelve un reporte tuyo.",
	},
	{
		key: "errand_counteroffer",
		label: "Contraofertas de mandados",
		hint: "Cuando un repartidor propone otra tarifa para tu mandado.",
	},
	{
		key: "errand_expired",
		label: "Mandados sin repartidor",
		hint: "Cuando nadie tomó tu mandado a tiempo.",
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
		key: "pin_released",
		label: "Código de entrega liberado",
		hint: "Cuando el negocio libera el código: ya puedes confirmar la entrega sin pedirlo.",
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
];

export const NotificationsScreen = ({ navigation }: any) => {
	const { colors } = useTheme();
	const accent = useRoleColor();
	const { showDialog } = useDialog();
	const { userData, updateNotificationPrefs } = useUser();
	const appRole = useAppStore((s) => s.appRole);
	const prefs = userData?.notificationPrefs ?? {};
	const options =
		appRole === "driver"
			? DRIVER_OPTIONS
			: appRole === "client"
				? CLIENT_OPTIONS
				: BUSINESS_OPTIONS;
	const supabase = useSupabaseContext();
	const [testing, setTesting] = useState(false);

	// Manda un aviso de prueba a este mismo usuario para comprobar que todo está configurado.
	const sendTest = async () => {
		setTesting(true);
		try {
			const { data, error } = await supabase.rpc("send_test_push");
			if (error) throw error;
			showDialog(
				data === 0
					? {
							title: "Este dispositivo no está registrado",
							message:
								"Acepta el permiso de notificaciones y usa una versión instalada de la app (no Expo Go). Vuelve a abrir la app e inténtalo de nuevo.",
							intent: "warning",
						}
					: {
							title: "Aviso enviado",
							message:
								"En unos segundos debería llegarte una notificación. Si no llega, falta configurar Firebase o el servidor de avisos.",
							intent: "success",
						},
			);
		} catch (error: any) {
			showDialog({
				title: "No se pudo enviar",
				message: error?.message ?? "Inténtalo de nuevo.",
				intent: "error",
			});
		} finally {
			setTesting(false);
		}
	};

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
			<ScrollView contentContainerStyle={styles.content}>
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
				<TouchableOpacity
					style={[styles.testButton, { borderColor: accent }]}
					onPress={sendTest}
					disabled={testing}
					activeOpacity={0.7}
				>
					<Text style={{ color: accent, fontWeight: FontWeight.semibold }}>
						{testing ? "Enviando…" : "Enviar notificación de prueba"}
					</Text>
				</TouchableOpacity>
			</ScrollView>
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
	testButton: {
		marginTop: Spacing.lg,
		alignItems: "center",
		paddingVertical: Spacing.md,
		borderRadius: 12,
		borderWidth: 1.5,
	},
});
