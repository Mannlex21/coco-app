import { StyleSheet, TouchableOpacity, useWindowDimensions, View } from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { Text } from "@coco/shared/components/Typography";
import { BorderRadius, FontSize, FontWeight, Spacing } from "@coco/shared/config/theme";
import { useTheme } from "@coco/shared/hooks/useTheme";

interface Props {
	/** Cada botón aparece solo si trae su acción. */
	onRoute?: () => void;
	onCall?: () => void;
	onWhatsapp?: () => void;
	disabled?: boolean;
}

/** Pantalla ancha: ícono y texto en renglón; en teléfono, el ícono arriba del texto. */
const WIDE = 600;

/**
 * «Cómo llegar» (azul), «Llamar» (naranja) y «WhatsApp» (verde), lado a lado y del mismo ancho. Los colores son los mismos
 * en todas las apps: no cambian con el rol.
 */
export const ContactButtons = ({ onRoute, onCall, onWhatsapp, disabled }: Props) => {
	const { colors } = useTheme();
	const wide = useWindowDimensions().width >= WIDE;
	const buttons = [
		onRoute && { key: "route", icon: "navigate-outline", label: "Cómo llegar", fg: colors.info, bg: colors.infoLight, onPress: onRoute, off: false },
		onCall && { key: "call", icon: "call-outline", label: "Llamar", fg: colors.businessBg, bg: colors.businessLight, onPress: onCall, off: !!disabled },
		onWhatsapp && { key: "whatsapp", icon: "logo-whatsapp", label: "WhatsApp", fg: colors.success, bg: colors.successLight, onPress: onWhatsapp, off: !!disabled },
	].filter(Boolean) as { key: string; icon: React.ComponentProps<typeof Ionicons>["name"]; label: string; fg: string; bg: string; onPress: () => void; off: boolean }[];

	return (
		<View style={styles.row}>
			{buttons.map((b) => (
				<TouchableOpacity
					key={b.key}
					style={[styles.btn, wide && styles.btnWide, { backgroundColor: b.bg, opacity: b.off ? 0.5 : 1 }]}
					onPress={b.onPress}
					disabled={b.off}
					accessibilityRole="button"
					accessibilityLabel={b.label}
				>
					<Ionicons name={b.icon} size={wide ? 18 : 22} color={b.fg} />
					<Text style={{ color: b.fg, fontWeight: FontWeight.semibold, fontSize: wide ? FontSize.md : FontSize.sm }}>{b.label}</Text>
				</TouchableOpacity>
			))}
		</View>
	);
};

const styles = StyleSheet.create({
	row: { flexDirection: "row", gap: Spacing.sm },
	btn: { flex: 1, alignItems: "center", justifyContent: "center", gap: 6, paddingVertical: Spacing.md, paddingHorizontal: Spacing.xs, borderRadius: BorderRadius.md },
	btnWide: { flexDirection: "row", gap: Spacing.xs, paddingVertical: Spacing.sm + 2 },
});
