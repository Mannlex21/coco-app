import { useState } from "react";
import { LayoutChangeEvent, StyleSheet, TouchableOpacity, View } from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { Text } from "@coco/shared/components/Typography";
import { BorderRadius, FontSize, FontWeight, Spacing } from "@coco/shared/config/theme";
import { useTheme } from "@coco/shared/hooks/useTheme";

export interface ContactButtonsProps {
	/** Cada botón aparece solo si trae su acción. */
	onRoute?: () => void;
	onCall?: () => void;
	onWhatsapp?: () => void;
	disabled?: boolean;
}

const ICON = 18;
const PAD_X = Spacing.sm;

/**
 * «Cómo llegar» (azul), «Llamar» (naranja) y «WhatsApp» (verde), lado a lado, del mismo ancho y siempre con el mismo alto.
 * Los colores son los mismos en todas las apps: no cambian con el rol. Si el ícono y el texto caben en una línea se muestran
 * juntos; si no (pantalla chica), queda solo el ícono para no crecer a lo alto.
 */
export const ContactButtons = ({ onRoute, onCall, onWhatsapp, disabled }: ContactButtonsProps) => {
	const { colors } = useTheme();
	const [rowWidth, setRowWidth] = useState(0);
	const [textWidth, setTextWidth] = useState(0);
	const buttons = [
		onRoute && { key: "route", icon: "navigate-outline", label: "Cómo llegar", fg: colors.info, bg: colors.infoLight, onPress: onRoute, off: false },
		onCall && { key: "call", icon: "call-outline", label: "Llamar", fg: colors.businessBg, bg: colors.businessLight, onPress: onCall, off: !!disabled },
		onWhatsapp && { key: "whatsapp", icon: "logo-whatsapp", label: "WhatsApp", fg: colors.success, bg: colors.successLight, onPress: onWhatsapp, off: !!disabled },
	].filter(Boolean) as { key: string; icon: React.ComponentProps<typeof Ionicons>["name"]; label: string; fg: string; bg: string; onPress: () => void; off: boolean }[];

	// Ancho de cada botón vs. lo que ocupa su contenido (el texto más largo se mide en un Text invisible).
	const longest = buttons.reduce((a, b) => (b.label.length > a.length ? b.label : a), "");
	const each = buttons.length ? (rowWidth - Spacing.sm * (buttons.length - 1)) / buttons.length : 0;
	const needed = ICON + Spacing.xs + textWidth + PAD_X * 2;
	const showText = rowWidth > 0 && textWidth > 0 && each >= needed;

	return (
		<View style={styles.row} onLayout={(e: LayoutChangeEvent) => setRowWidth(e.nativeEvent.layout.width)}>
			<Text
				style={styles.measure}
				numberOfLines={1}
				onLayout={(e) => setTextWidth(Math.ceil(e.nativeEvent.layout.width))}
				pointerEvents="none"
				accessibilityElementsHidden
				importantForAccessibility="no-hide-descendants"
			>
				{longest}
			</Text>
			{buttons.map((b) => (
				<TouchableOpacity
					key={b.key}
					style={[styles.btn, { backgroundColor: b.bg, opacity: b.off ? 0.5 : 1 }]}
					onPress={b.onPress}
					disabled={b.off}
					accessibilityRole="button"
					accessibilityLabel={b.label}
				>
					<Ionicons name={b.icon} size={ICON} color={b.fg} />
					{showText && (
						<Text numberOfLines={1} style={{ color: b.fg, fontWeight: FontWeight.semibold, fontSize: FontSize.md }}>
							{b.label}
						</Text>
					)}
				</TouchableOpacity>
			))}
		</View>
	);
};

const styles = StyleSheet.create({
	row: { flexDirection: "row", gap: Spacing.sm },
	btn: { flex: 1, flexDirection: "row", alignItems: "center", justifyContent: "center", gap: Spacing.xs, height: 44, paddingHorizontal: PAD_X, borderRadius: BorderRadius.md },
	// Mide el texto más largo sin verse ni ocupar lugar.
	measure: { position: "absolute", opacity: 0, fontSize: FontSize.md, fontWeight: FontWeight.semibold },
});
