import { useEffect, useRef, useState, type ComponentProps, type ComponentRef, type ReactNode } from "react";
import { Pressable, StyleSheet, TouchableOpacity, useWindowDimensions, View } from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { GatedModal } from "@coco/shared/components/GatedModal";
import { Text } from "@coco/shared/components/Typography";
import { BorderRadius, FontSize, FontWeight, Spacing } from "@coco/shared/config/theme";
import { useTheme } from "@coco/shared/hooks/useTheme";

const PANEL_WIDTH = 420;
const PANEL_MAX_HEIGHT = 560;
const EDGE = 8;

interface Props {
	icon: ComponentProps<typeof Ionicons>["name"];
	/** Encabeza el panel. */
	title: string;
	/** Nombre del botón para lectores de pantalla. */
	label: string;
	badge: number;
	badgeColor: string;
	/** A partir de aquí el número se muestra como «N+». */
	badgeMax?: number;
	/** Si se da, el botón hace esto en vez de desplegar el panel (teléfono). */
	onPress?: () => void;
	children: (close: () => void) => ReactNode;
}

/** Icono del encabezado con su número; despliega un panel bajo él. Lo usan la campana, el carrito y «por agendar». */
export const HeaderMenu = ({ icon, title, label, badge, badgeColor, badgeMax = 99, onPress, children }: Props) => {
	const { colors } = useTheme();
	const { width, height } = useWindowDimensions();
	const button = useRef<ComponentRef<typeof View>>(null);
	const [anchor, setAnchor] = useState<{ top: number; right: number } | null>(null);
	const close = () => setAnchor(null);
	// Al girar o cambiar el tamaño el botón se mueve: se cierra en vez de quedar descuadrado.
	useEffect(() => setAnchor(null), [width, height]);

	const open = () =>
		// `measure` (desde la raíz) y no `measureInWindow`: en Android éste descuenta la barra de estado y el modal no.
		button.current?.measure((_x, _y, w, h, pageX, pageY) =>
			setAnchor({ top: pageY + h + EDGE, right: Math.max(EDGE, Math.min(width - pageX - w, width - PANEL_WIDTH - EDGE)) }),
		);

	return (
		<>
			<TouchableOpacity
				ref={button}
				style={[styles.button, { backgroundColor: colors.inputBg }]}
				onPress={onPress ?? open}
				hitSlop={8}
				accessibilityRole="button"
				accessibilityLabel={label}
			>
				<Ionicons name={icon} size={22} color={colors.textPrimaryLight} />
				{badge > 0 && (
					<View style={[styles.badge, { backgroundColor: badgeColor }]}>
						<Text style={[styles.badgeText, { color: badgeColor === colors.error ? colors.textOnStrong : colors.textOnPrimary }]}>{badge > badgeMax ? `${badgeMax}+` : badge}</Text>
					</View>
				)}
			</TouchableOpacity>
			{!onPress && (
				<GatedModal visible={!!anchor} transparent animationType="fade" statusBarTranslucent navigationBarTranslucent onRequestClose={close}>
					<Pressable style={StyleSheet.absoluteFill} onPress={close} accessibilityLabel={`Cerrar ${title.toLowerCase()}`} />
					{anchor && (
						<View
							style={[
								styles.panel,
								anchor,
								{ maxHeight: Math.min(PANEL_MAX_HEIGHT, height - anchor.top - Spacing.lg), backgroundColor: colors.backgroundLight, borderColor: colors.borderLight },
							]}
						>
							<Text style={[styles.title, { color: colors.textPrimaryLight }]}>{title}</Text>
							{children(close)}
						</View>
					)}
				</GatedModal>
			)}
		</>
	);
};

const styles = StyleSheet.create({
	button: { width: 44, height: 44, borderRadius: BorderRadius.md, alignItems: "center", justifyContent: "center" },
	badge: {
		position: "absolute",
		top: -2,
		right: -2,
		minWidth: 18,
		height: 18,
		borderRadius: 9,
		paddingHorizontal: 4,
		alignItems: "center",
		justifyContent: "center",
	},
	badgeText: { fontSize: 11, fontWeight: FontWeight.bold },
	panel: {
		position: "absolute",
		width: PANEL_WIDTH,
		borderWidth: 1,
		borderRadius: BorderRadius.lg,
		overflow: "hidden",
		boxShadow: "0px 8px 24px rgba(0, 0, 0, 0.16)",
	},
	title: { fontSize: FontSize.lg, fontWeight: FontWeight.bold, paddingHorizontal: Spacing.lg, paddingTop: Spacing.lg },
});
