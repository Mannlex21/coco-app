import { View, TouchableOpacity, StyleSheet } from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { Text } from "@coco/shared/components/Typography";
import { FontSize, FontWeight } from "@coco/shared/config/theme";

/** Fila de contacto o dirección: ícono, texto y una acción (Cómo llegar) o un botón aparte debajo (WhatsApp). */
export const LinkRow = ({
	icon,
	text,
	color,
	onPress,
	action,
	actionColor,
	onAction,
}: {
	icon: React.ComponentProps<typeof Ionicons>["name"];
	text: string;
	color: string;
	onPress?: () => void;
	action?: string;
	actionColor?: string;
	// Si se indica, la acción es un botón aparte (ej. WhatsApp junto a la llamada).
	onAction?: () => void;
}) => (
	<View style={{ gap: 4 }}>
		<TouchableOpacity
			style={styles.linkRow}
			onPress={onPress}
			disabled={!onPress}
			activeOpacity={0.6}
		>
			<Ionicons name={icon} size={16} color={color} />
			<Text style={{ color, fontSize: FontSize.md, flex: 1 }}>{text}</Text>
			{action && onPress && !onAction ? (
				<>
					<Ionicons name="navigate" size={14} color={actionColor} />
					<Text
						style={{
							color: actionColor,
							fontSize: FontSize.sm,
							fontWeight: FontWeight.semibold,
						}}
					>
						{action}
					</Text>
				</>
			) : null}
		</TouchableOpacity>
		{/* El botón aparte (WhatsApp) va debajo del número. */}
		{action && onAction ? (
			<TouchableOpacity
				style={styles.linkRow}
				onPress={onAction}
				hitSlop={8}
			>
				<Ionicons name="logo-whatsapp" size={16} color={actionColor} />
				<Text
					style={{
						color: actionColor,
						fontSize: FontSize.sm,
						fontWeight: FontWeight.semibold,
					}}
				>
					{action}
				</Text>
			</TouchableOpacity>
		) : null}
	</View>
);

const styles = StyleSheet.create({
	linkRow: { flexDirection: "row", alignItems: "center", gap: 8 },
});
