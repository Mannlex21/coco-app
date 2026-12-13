import { useState } from "react";
import { ActivityIndicator, Modal, StyleSheet, Switch, TouchableOpacity, View } from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { Text } from "@coco/shared/components/Typography";
import { MenuRow } from "@coco/shared/components/MenuKit";
import { PasswordInput } from "@coco/shared/components/PasswordInput";
import { BorderRadius, FontSize, FontWeight, Spacing } from "@coco/shared/config/theme";
import { useAppStore } from "@coco/shared/hooks/useAppStore";
import { useHasPassword } from "@coco/shared/hooks/useHasPassword";
import { useRoleColor } from "@coco/shared/hooks/useRoleColor";
import { useTheme } from "@coco/shared/hooks/useTheme";
import { authenticateBiometric, useBiometricAvailable, useBiometricStore } from "@coco/shared/hooks/useBiometricLock";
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
			if (!enabled && !(await authenticateBiometric("Confirma tu huella"))) {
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
				title="Entrar con huella"
				leading={<Ionicons name="finger-print" size={22} color={colors.textSecondaryLight} />}
				right={
					<Switch
						value={enabled}
						onValueChange={onToggle}
						trackColor={{ false: colors.borderLight, true: accent }}
						thumbColor={colors.textOnPrimary}
					/>
				}
				last={last}
			/>
			<Modal visible={asking} transparent animationType="fade" onRequestClose={() => setAsking(false)}>
				<View style={[styles.backdrop, { backgroundColor: colors.scrim }]}>
					<View style={[styles.card, { backgroundColor: colors.surfaceLight }]}>
						<Text style={[styles.title, { color: colors.textPrimaryLight }]}>
							{enabled ? "Desactivar huella" : "Activar huella"}
						</Text>
						<Text style={{ color: colors.textSecondaryLight }}>Escribe tu contraseña para confirmar.</Text>
						<PasswordInput
							value={password}
							onChangeText={setPassword}
							placeholder="Contraseña"
							placeholderTextColor={colors.textSecondaryLight}
							autoFocus
							onSubmitEditing={confirm}
							style={[styles.input, { backgroundColor: colors.inputBg, color: colors.textPrimaryLight }]}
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
			</Modal>
		</>
	);
};

const styles = StyleSheet.create({
	backdrop: { flex: 1, alignItems: "center", justifyContent: "center", padding: Spacing.lg },
	card: { alignSelf: "stretch", borderRadius: BorderRadius.xl, padding: Spacing.lg, gap: Spacing.sm },
	title: { fontSize: FontSize.xl, fontWeight: FontWeight.bold },
	input: { height: 48, borderRadius: BorderRadius.md, paddingHorizontal: Spacing.md, fontSize: FontSize.md },
	actions: { flexDirection: "row", justifyContent: "flex-end", gap: Spacing.lg, marginTop: Spacing.sm },
	action: { minWidth: 72, height: 40, alignItems: "center", justifyContent: "center" },
});
