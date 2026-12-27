import { useEffect, useRef, useState, type ComponentRef } from "react";
import { Pressable, StyleSheet, TouchableOpacity, useWindowDimensions, View } from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { useNavigation } from "@react-navigation/native";
import { Text } from "@coco/shared/components/Typography";
import { GatedModal } from "@coco/shared/components/GatedModal";
import { BorderRadius, FontSize, FontWeight, Spacing } from "@coco/shared/config/theme";
import { useIsTablet } from "@coco/shared/hooks/useIsTablet";
import { InboxList } from "@coco/shared/screens/InboxScreen";
import { useUnreadCount } from "@coco/shared/hooks/useInbox";
import { useTheme } from "@coco/shared/hooks/useTheme";

const PANEL_WIDTH = 420;
const PANEL_MAX_HEIGHT = 560;
const EDGE = 8;

/**
 * Campana con el número de avisos sin leer. En teléfono abre la bandeja ("Inbox") del navegador principal; en tablet y
 * computadora despliega los avisos en un panel bajo ella.
 */
export const NotificationBell = () => {
	const { colors } = useTheme();
	const navigation = useNavigation<any>();
	const unread = useUnreadCount();
	const tablet = useIsTablet();
	const { width, height } = useWindowDimensions();
	const bell = useRef<ComponentRef<typeof View>>(null);
	const [anchor, setAnchor] = useState<{ top: number; right: number } | null>(null);
	const close = () => setAnchor(null);
	// Al girar o cambiar el tamaño la campana se mueve: se cierra en vez de quedar descuadrado.
	useEffect(() => setAnchor(null), [width, height]);

	const press = () => {
		if (!tablet) return navigation.navigate("Inbox");
		// `measure` (desde la raíz) y no `measureInWindow`: en Android éste descuenta la barra de estado y el modal no.
		bell.current?.measure((_x, _y, w, h, pageX, pageY) =>
			setAnchor({ top: pageY + h + EDGE, right: Math.max(EDGE, Math.min(width - pageX - w, width - PANEL_WIDTH - EDGE)) }),
		);
	};

	const button = (
		<TouchableOpacity
			ref={bell}
			style={[styles.bell, { backgroundColor: colors.inputBg }]}
			onPress={press}
			hitSlop={8}
			accessibilityLabel={unread > 0 ? `Notificaciones, ${unread} sin leer` : "Notificaciones"}
		>
			<Ionicons name="notifications-outline" size={22} color={colors.textPrimaryLight} />
			{unread > 0 && (
				<View style={[styles.badge, { backgroundColor: colors.error }]}>
					<Text style={[styles.badgeText, { color: colors.textOnPrimary }]}>{unread > 9 ? "9+" : unread}</Text>
				</View>
			)}
		</TouchableOpacity>
	);
	if (!tablet) return button;
	return (
		<>
			{button}
			<GatedModal visible={!!anchor} transparent animationType="fade" statusBarTranslucent navigationBarTranslucent onRequestClose={close}>
				<Pressable style={StyleSheet.absoluteFill} onPress={close} accessibilityLabel="Cerrar notificaciones" />
				{anchor && (
					<View
						style={[
							styles.panel,
							anchor,
							{ maxHeight: Math.min(PANEL_MAX_HEIGHT, height - anchor.top - Spacing.lg), backgroundColor: colors.backgroundLight, borderColor: colors.borderLight },
						]}
					>
						<Text style={[styles.title, { color: colors.textPrimaryLight }]}>Notificaciones</Text>
						<InboxList onLeave={close} />
					</View>
				)}
			</GatedModal>
		</>
	);
};

const styles = StyleSheet.create({
	bell: { width: 44, height: 44, borderRadius: BorderRadius.md, alignItems: "center", justifyContent: "center" },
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
