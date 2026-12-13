import { StyleSheet, TouchableOpacity, View } from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { Text } from "@coco/shared/components/Typography";
import { BorderRadius, FontWeight, Spacing } from "@coco/shared/config/theme";
import { useTheme } from "@coco/shared/hooks/useTheme";

interface Props {
	/** Cada botón aparece solo si trae su acción. */
	onRoute?: () => void;
	onCall?: () => void;
	onWhatsapp?: () => void;
	disabled?: boolean;
	/** Color del rol de la app (texto e íconos); el fondo es su versión clara. */
	role: "client" | "business" | "driver";
	/** Botones al centro en vez de a la izquierda. */
	centered?: boolean;
}

/** «Cómo llegar», «Llamar» y «WhatsApp» como botones lado a lado (WhatsApp en verde). */
export const ContactButtons = ({ onRoute, onCall, onWhatsapp, disabled, role, centered }: Props) => {
	const { colors } = useTheme();
	const fg = role === "client" ? colors.clientBg : role === "driver" ? colors.driverBg : colors.businessBg;
	const bg = role === "client" ? colors.clientLight : role === "driver" ? colors.infoLight : colors.businessLight;
	const dim = { opacity: disabled ? 0.5 : 1 };
	return (
		<View style={[styles.row, centered && { justifyContent: "center" }]}>
			{onRoute && (
				<TouchableOpacity style={[styles.btn, { backgroundColor: bg }]} onPress={onRoute}>
					<Ionicons name="navigate-outline" size={18} color={fg} />
					<Text style={{ color: fg, fontWeight: FontWeight.semibold }}>Cómo llegar</Text>
				</TouchableOpacity>
			)}
			{onCall && (
				<TouchableOpacity style={[styles.btn, { backgroundColor: bg }, dim]} onPress={onCall} disabled={disabled}>
					<Ionicons name="call-outline" size={18} color={fg} />
					<Text style={{ color: fg, fontWeight: FontWeight.semibold }}>Llamar</Text>
				</TouchableOpacity>
			)}
			{onWhatsapp && (
				<TouchableOpacity style={[styles.btn, { backgroundColor: colors.successLight }, dim]} onPress={onWhatsapp} disabled={disabled}>
					<Ionicons name="logo-whatsapp" size={18} color={colors.success} />
					<Text style={{ color: colors.success, fontWeight: FontWeight.semibold }}>WhatsApp</Text>
				</TouchableOpacity>
			)}
		</View>
	);
};

const styles = StyleSheet.create({
	row: { flexDirection: "row", flexWrap: "wrap", gap: Spacing.sm },
	btn: { flexDirection: "row", alignItems: "center", gap: Spacing.xs, paddingHorizontal: Spacing.md, paddingVertical: Spacing.sm, borderRadius: BorderRadius.md },
});
