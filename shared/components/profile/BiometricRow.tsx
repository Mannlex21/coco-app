import { AppSwitch } from "@coco/shared/components/AppSwitch";
import { InputField } from "@coco/shared/components/InputField";
import { useState } from "react";
import { ActivityIndicator, StyleSheet, TouchableOpacity, View  } from "react-native";
import { GatedModal } from "@coco/shared/components/GatedModal";
import { BiometricIcon } from "@coco/shared/components/BiometricIcon";
import { Text } from "@coco/shared/components/Typography";
import { MenuRow } from "@coco/shared/components/MenuKit";
import { BorderRadius, FontSize, FontWeight, Spacing } from "@coco/shared/config/theme";
import { useAppStore } from "@coco/shared/hooks/useAppStore";
import { useHasPassword } from "@coco/shared/hooks/useHasPassword";
import { useRoleColor } from "@coco/shared/hooks/useRoleColor";
import { useTheme } from "@coco/shared/hooks/useTheme";
import { authenticateBiometric, biometricName, useBiometricAvailable, useBiometricKind, useBiometricStore } from "@coco/shared/hooks/useBiometricLock";
import { useDialog } from "@coco/shared/providers/DialogContext";
import { useSupabaseContext } from "@coco/shared/providers/SupabaseContext";

/**
 * Fila "Entrar con huella" del perfil. Activar o desactivar pide la contraseña de la cuenta (la huella solo desbloquea la
 * sesión ya guardada). Una cuenta solo de Google no tiene contraseña: ahí se confirma con la huella. Se oculta si el
 * teléfono no tiene huella registrada.
 */
export const BiometricRow = ({ last }: { last?: boolean }) => {
	const { colors } = useTheme();
	const accent = useRoleColor();
	const supabase = useSupabaseContext();
	const { showDialog } = useDialog();
	const user = useAppStore((s) => s.user);
	const hasPassword = useHasPassword();
	const available = useBiometricAvailable();
	const name = biometricName(useBiometricKind());
	const enabled = useBiometricStore((s) => !!user && s.enabledFor === user.id);
	const [asking, setAsking] = useState(false);
	const [password, setPassword] = useState("");
	const [busy, setBusy] = useState(false);

	if (!available || !user) return null;

	const apply = async () => {
		if (enabled) await useBiometricStore.getState().disable();
		else await useBiometricStore.getState().enable(user.id);
	};

	const onToggle = async () => {
		if (hasPassword) {
			setPassword("");
			setAsking(true);
			return;
		}
		if (hasPassword === null) return;
		// Cuenta sin contraseña: confirma con la huella.
		if (await authenticateBiometric(enabled ? "Confirma para desactivar" : "Confirma para activar")) await apply();
	};

	const confirm = async () => {
		if (!password) return;
		setBusy(true);
		try {
			const { error } = await supabase.auth.signInWithPassword({ email: user.email ?? "", password });
			if (error) throw new Error("La contraseña es incorrecta.");
			// Al activar se comprueba que la huella funcione antes de dejarla como única llave.
			if (!enabled && !(await authenticateBiometric(`Confirma con ${name}`))) {
				setAsking(false);
				return;
			}
			await apply();
			setAsking(false);
		} catch (e: any) {
			showDialog({ title: "No se pudo confirmar", message: e?.message ?? "Inténtalo de nuevo.", intent: "error" });
		} finally {
			setBusy(false);
		}
	};

	return (
		<>
			<MenuRow
				title={`Entrar con ${name}`}
				leading={<BiometricIcon size={22} color={colors.textSecondaryLight} />}
				right={
					<AppSwitch
						value={enabled}
						onValueChange={onToggle}
					/>
				}
				last={last}
			/>
			<GatedModal visible={asking} transparent animationType="fade" onRequestClose={() => setAsking(false)}>
				<View style={[styles.backdrop, { backgroundColor: colors.scrim }]}>
					<View style={[styles.card, { backgroundColor: colors.surfaceLight, borderColor: colors.borderStrong }]}>
						<Text style={[styles.title, { color: colors.textPrimaryLight }]}>
							{enabled ? `Desactivar ${name}` : `Activar ${name}`}
						</Text>
						<Text style={{ color: colors.textSecondaryLight }}>Escribe tu contraseña para confirmar.</Text>
						<InputField
							value={password}
							onChangeText={setPassword}
							placeholder="Contraseña"
							autoFocus
							onSubmitEditing={confirm}
							flush
							secureTextEntry
						/>
						<View style={styles.actions}>
							<TouchableOpacity onPress={() => setAsking(false)} disabled={busy} style={styles.action}>
								<Text style={{ color: colors.textSecondaryLight, fontWeight: FontWeight.semibold }}>Cancelar</Text>
							</TouchableOpacity>
							<TouchableOpacity onPress={confirm} disabled={busy || !password} style={[styles.action, { opacity: password ? 1 : 0.5 }]}>
								{busy ? (
									<ActivityIndicator color={accent} />
								) : (
									<Text style={{ color: accent, fontWeight: FontWeight.bold }}>Confirmar</Text>
								)}
							</TouchableOpacity>
						</View>
					</View>
				</View>
			</GatedModal>
		</>
	);
};

const styles = StyleSheet.create({
	backdrop: { flex: 1, alignItems: "center", justifyContent: "center", padding: Spacing.lg },
	card: { width: "100%", maxWidth: 480, borderRadius: BorderRadius.xl, borderWidth: 1, padding: Spacing.lg, gap: Spacing.sm },
	title: { fontSize: FontSize.xl, fontWeight: FontWeight.bold },
	actions: { flexDirection: "row", justifyContent: "flex-end", gap: Spacing.lg, marginTop: Spacing.sm },
	action: { minWidth: 72, height: 40, alignItems: "center", justifyContent: "center" },
});
