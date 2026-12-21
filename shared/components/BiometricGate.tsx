import { BiometricIcon } from "@coco/shared/components/BiometricIcon";
import { useCallback, useEffect, useRef, type ReactNode } from "react";
import { AppState, StyleSheet, TouchableOpacity, View } from "react-native";
import { Text } from "@coco/shared/components/Typography";
import { PrimaryButton } from "@coco/shared/components/PrimaryButton";
import { FontSize, FontWeight, Spacing } from "@coco/shared/config/theme";
import { useAppStore } from "@coco/shared/hooks/useAppStore";
import { useRoleColor } from "@coco/shared/hooks/useRoleColor";
import { useTheme } from "@coco/shared/hooks/useTheme";
import { authenticateBiometric, LOCK_AFTER_MS, signOutKeepingBiometric, useBiometricKind, useBiometricStore } from "@coco/shared/hooks/useBiometricLock";
import { unregisterPushToken } from "@coco/shared/hooks/usePushNotifications";
import { useSupabaseContext } from "@coco/shared/providers/SupabaseContext";

/**
 * Solo la app de administración: la tapa con la pantalla de huella cuando la cuenta la tiene activada, al abrirla y al
 * volver de segundo plano tras LOCK_AFTER_MS. La app queda montada debajo (no pierde su navegación). Sin sesión no hace nada.
 */
export const BiometricGate = ({ children }: { children: ReactNode }) => {
	const { colors } = useTheme();
	const accent = useRoleColor();
	const supabase = useSupabaseContext();
	const userId = useAppStore((s) => s.user?.id);
	const { ready, enabledFor, locked } = useBiometricStore();
	const kind = useBiometricKind();
	const active = !!userId && enabledFor === userId;
	const covered = active && (locked || !ready);
	const prompting = useRef(false);

	const tryUnlock = useCallback(async () => {
		if (prompting.current) return;
		prompting.current = true;
		const ok = await authenticateBiometric("Desbloquea Coco");
		prompting.current = false;
		if (ok) useBiometricStore.getState().unlock();
	}, []);

	// Pide la huella sola en cuanto la pantalla de bloqueo aparece.
	useEffect(() => {
		if (active && ready && locked) void tryUnlock();
	}, [active, ready, locked, tryUnlock]);

	// Vuelve a bloquear tras un rato en segundo plano.
	useEffect(() => {
		if (!active) return;
		let leftAt: number | null = null;
		const sub = AppState.addEventListener("change", (state) => {
			if (state === "background") leftAt = Date.now();
			else if (state === "active" && leftAt !== null) {
				if (Date.now() - leftAt >= LOCK_AFTER_MS) useBiometricStore.getState().lock();
				leftAt = null;
			}
		});
		return () => sub.remove();
	}, [active]);

	const signOut = async () => {
		try {
			await unregisterPushToken(supabase);
		} catch {
			// Sin red no impide cerrar sesión.
		}
		await signOutKeepingBiometric(supabase);
	};

	return (
		<View style={styles.flex}>
			{children}
			{covered && (
				<View style={[StyleSheet.absoluteFill, styles.lock, { backgroundColor: colors.backgroundLight }]}>
					<BiometricIcon size={72} color={accent} />
					<Text style={[styles.title, { color: colors.textPrimaryLight }]}>Coco está bloqueada</Text>
					<Text style={[styles.subtitle, { color: colors.textSecondaryLight }]}>
						Usa {kind === "face" ? "Face ID" : "tu huella"} para entrar a tu sesión.
					</Text>
					{ready && (
						<>
							<PrimaryButton title={kind === "face" ? "Usar Face ID" : "Usar huella"} onPress={tryUnlock} style={styles.button} />
							<TouchableOpacity onPress={signOut} hitSlop={10} accessibilityRole="button">
								<Text style={{ color: colors.textSecondaryLight, fontWeight: FontWeight.semibold }}>Cerrar sesión</Text>
							</TouchableOpacity>
						</>
					)}
				</View>
			)}
		</View>
	);
};

const styles = StyleSheet.create({
	flex: { flex: 1 },
	lock: { alignItems: "center", justifyContent: "center", padding: Spacing.lg, gap: Spacing.sm, zIndex: 100 },
	title: { fontSize: FontSize.xl, fontWeight: FontWeight.bold, marginTop: Spacing.sm },
	subtitle: { textAlign: "center", marginBottom: Spacing.md },
	button: { alignSelf: "stretch", marginBottom: Spacing.sm },
});
