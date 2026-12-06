import { View, Text, Switch, StyleSheet } from "react-native";
import { useTheme } from "@coco/shared/hooks/useTheme";
import { FontSize, FontWeight, Spacing } from "@coco/shared/config/theme";
import { ScreenHeader } from "@coco/shared/components";
import { useUser } from "@coco/shared/hooks";
import { useDialog } from "@coco/shared/providers";

// Claves = tipo de aviso que manda el servidor (data.type).
const OPTIONS = [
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
];

export const NotificationsScreen = ({ navigation }: any) => {
	const { colors } = useTheme();
	const { showDialog } = useDialog();
	const { userData, updateNotificationPrefs } = useUser();
	const prefs = userData?.notificationPrefs ?? {};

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
				{OPTIONS.map((o) => (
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
								true: colors.businessBg,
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
