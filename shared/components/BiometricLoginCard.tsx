import { useEffect, useRef, useState, type ReactNode } from "react";
import { ActivityIndicator, Animated, Easing, StyleSheet, TouchableOpacity, type StyleProp, type ViewStyle } from "react-native";
import { BiometricIcon } from "@coco/shared/components/BiometricIcon";
import { Text } from "@coco/shared/components/Typography";
import { BorderRadius, FontSize, FontWeight, Spacing } from "@coco/shared/config/theme";
import { useAppStore } from "@coco/shared/hooks/useAppStore";
import { useRoleColor } from "@coco/shared/hooks/useRoleColor";
import { useTheme } from "@coco/shared/hooks/useTheme";
import { signInWithRemembered, useBiometricAvailable, useBiometricStore } from "@coco/shared/hooks/useBiometricLock";
import { useDialog } from "@coco/shared/providers/DialogContext";
import { useSupabaseContext } from "@coco/shared/providers/SupabaseContext";

/**
 * Cuenta recordada que muestra el acceso. Mientras la sesión carga se conserva la que había: al entrar con huella se
 * borra con el acceso aún en pantalla, que cambiaba al formulario y movía el logo del que parte la animación.
 */
const useShownAccount = () => {
	const remembered = useBiometricStore((s) => s.remembered);
	const loading = useAppStore((s) => s.isLoadingAuth);
	const shown = useRef(remembered);
	if (!loading) shown.current = remembered;
	return shown.current;
};

/**
 * Estado del acceso rápido: si la última sesión se cerró con la huella activada, el acceso muestra solo "Entrar como …"
 * hasta que el usuario elige "Ingresar con otra cuenta". Mientras se consulta la huella del teléfono se asume que sí.
 */
export const useQuickLogin = () => {
	const remembered = useShownAccount();
	const available = useBiometricAvailable();
	const [otherAccount, setOtherAccount] = useState(false);
	return { quickLogin: !!remembered && available !== false && !otherAccount, otherAccount, setOtherAccount };
};

/** Aparece con un fundido y un leve desplazamiento hacia arriba. `animate=false` lo muestra de golpe. */
export const FadeSlide = ({ animate = true, style, children }: { animate?: boolean; style?: StyleProp<ViewStyle>; children: ReactNode }) => {
	const progress = useRef(new Animated.Value(animate ? 0 : 1)).current;
	useEffect(() => {
		if (!animate) return;
		Animated.timing(progress, { toValue: 1, duration: 320, easing: Easing.out(Easing.cubic), useNativeDriver: true }).start();
	}, [animate, progress]);
	return (
		<Animated.View
			style={[
				style,
				{ opacity: progress, transform: [{ translateY: progress.interpolate({ inputRange: [0, 1], outputRange: [16, 0] }) }] },
			]}
		>
			{children}
		</Animated.View>
	);
};

/** Acceso rápido: botón "Entrar como …" (solo huella), "Ingresar con otra cuenta" y el enlace para registrarse. */
export const BiometricLoginCard = ({ onOther, onRegister }: { onOther: () => void; onRegister?: () => void }) => {
	const { colors } = useTheme();
	const accent = useRoleColor();
	const supabase = useSupabaseContext();
	const { showDialog } = useDialog();
	const remembered = useShownAccount();
	const [busy, setBusy] = useState(false);
	const leave = useRef(new Animated.Value(0)).current;

	if (!remembered) return null;

	const enter = async () => {
		setBusy(true);
		try {
			const error = await signInWithRemembered(supabase);
			if (error) showDialog({ title: "No se pudo entrar", message: error, intent: "error" });
			// Al entrar, el listener de sesión de la app carga la cuenta y cambia de pantalla.
		} finally {
			setBusy(false);
		}
	};

	// Sale con un fundido antes de que aparezca el formulario.
	const other = () =>
		Animated.timing(leave, { toValue: 1, duration: 180, easing: Easing.in(Easing.quad), useNativeDriver: true }).start(onOther);

	return (
		<FadeSlide>
			<Animated.View
				style={{
					opacity: leave.interpolate({ inputRange: [0, 1], outputRange: [1, 0] }),
					transform: [{ translateY: leave.interpolate({ inputRange: [0, 1], outputRange: [0, -8] }) }],
				}}
			>
				<TouchableOpacity
					onPress={enter}
					disabled={busy}
					accessibilityRole="button"
					activeOpacity={0.85}
					style={[styles.button, { backgroundColor: accent }]}
				>
					{busy ? (
						<ActivityIndicator color={colors.textOnPrimary} />
					) : (
						<BiometricIcon size={32} color={colors.textOnPrimary} />
					)}
					<Text numberOfLines={1} style={[styles.buttonText, { color: colors.textOnPrimary }]}>
						Entrar como {remembered.name}
					</Text>
				</TouchableOpacity>
				<TouchableOpacity onPress={other} disabled={busy} hitSlop={8} accessibilityRole="button" style={styles.other}>
					<Text style={[styles.link, { color: colors.textSecondaryLight }]}>Ingresar con otra cuenta</Text>
				</TouchableOpacity>
				{onRegister && (
					<TouchableOpacity onPress={onRegister} style={styles.register}>
						<Text style={[styles.link, { color: accent }]}>¿No tienes cuenta? Regístrate</Text>
					</TouchableOpacity>
				)}
			</Animated.View>
		</FadeSlide>
	);
};

const styles = StyleSheet.create({
	button: { height: 56, flexDirection: "row", alignItems: "center", justifyContent: "center", gap: Spacing.sm, paddingHorizontal: Spacing.md, borderRadius: BorderRadius.md },
	buttonText: { flexShrink: 1, fontSize: FontSize.lg, fontWeight: FontWeight.bold },
	other: { alignSelf: "flex-start", paddingVertical: Spacing.sm, marginTop: Spacing.xs },
	register: { marginTop: Spacing.xl, alignItems: "center" },
	link: { fontSize: FontSize.sm, fontWeight: FontWeight.semibold },
});
