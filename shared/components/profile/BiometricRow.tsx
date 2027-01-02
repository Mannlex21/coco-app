import { AppSwitch } from "@coco/shared/components/AppSwitch";
import { InputField } from "@coco/shared/components/InputField";
import { useState } from "react";
import { StyleSheet, View } from "react-native";
import { AnimatedModal } from "@coco/shared/components/AnimatedModal";
import { SheetActions } from "@coco/shared/components/SheetActions";
import { BiometricIcon } from "@coco/shared/components/BiometricIcon";
import { Text } from "@coco/shared/components/Typography";
import { MenuRow } from "@coco/shared/components/MenuKit";
import { FontSize, FontWeight, Spacing } from "@coco/shared/config/theme";
import { useAppStore } from "@coco/shared/hooks/useAppStore";
import { useHasPassword } from "@coco/shared/hooks/useHasPassword";
import { useRoleColor } from "@coco/shared/hooks/useRoleColor";
import { useTheme } from "@coco/shared/hooks/useTheme";
import { authenticateBiometric, biometricName, useBiometricAvailable, useBiometricKind, useBiometricStore } from "@coco/shared/hooks/useBiometricLock";
import { useNotice } from "@coco/shared/components/StickyFooter";
import { useSupabaseContext } from "@coco/shared/providers/SupabaseContext";

/**
 * Fila "Entrar con huella" del perfil. Activar o desactivar pide la contraseña de la cuenta (la huella solo desbloquea la
 * sesión ya guardada). Una cuenta solo de Google no tiene contraseña: ahí se confirma con la huella. Se oculta si el
 * teléfono no tiene huella registrada.
 */
export const BiometricRow = ({ last }: { last?: boolean }) => {
	const { colors } = useTheme();
	const supabase = useSupabaseContext();
	const user = useAppStore((s) => s.user);
	const hasPassword = useHasPassword();
	const available = useBiometricAvailable();
	const name = biometricName(useBiometricKind());
	const enabled = useBiometricStore((s) => !!user && s.enabledFor === user.id);
	const [asking, setAsking] = useState(false);
	const [password, setPassword] = useState("");
	const [busy, setBusy] = useState(false);
	const notice = useNotice();
	/** Aviso bajo el campo: solo cuando lo que falla es la contraseña. */
	const [passwordError, setPasswordError] = useState<string>();

	if (!available || !user) return null;

	const apply = async () => {
		if (enabled) await useBiometricStore.getState().disable();
		else await useBiometricStore.getState().enable(user.id);
	};

	const onToggle = async () => {
		if (hasPassword) {
			setPassword("");
			notice.hide();
			setPasswordError(undefined);
			setAsking(true);
			return;
		}
		if (hasPassword === null) return;
		// Cuenta sin contraseña: confirma con la huella.
		if (await authenticateBiometric(enabled ? "Confirma para desactivar" : "Confirma para activar")) await apply();
	};

	const confirm = async () => {
		if (!password) {
			setPasswordError("Escribe tu contraseña.");
			notice.show("error", "Escribe tu contraseña.");
			return;
		}
		setBusy(true);
		try {
			const { error } = await supabase.auth.signInWithPassword({ email: user.email ?? "", password });
			if (error) {
				setPasswordError("La contraseña es incorrecta.");
				throw new Error("La contraseña es incorrecta.");
			}
			// Al activar se comprueba que la huella funcione antes de dejarla como única llave.
			if (!enabled && !(await authenticateBiometric(`Confirma con ${name}`))) {
				setAsking(false);
				return;
			}
			await apply();
			setAsking(false);
		} catch (e: any) {
			notice.show("error", e?.message ?? "No se pudo confirmar. Inténtalo de nuevo.");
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
			<AnimatedModal visible={asking} onRequestClose={() => setAsking(false)} variant="sheet">
				<View style={[styles.sheet, { backgroundColor: colors.surfaceLight }]}>
					<Text style={[styles.title, { color: colors.textPrimaryLight }]}>
						{enabled ? `Desactivar ${name}` : `Activar ${name}`}
					</Text>
					<Text style={{ color: colors.textSecondaryLight }}>Escribe tu contraseña para confirmar.</Text>
					<InputField
						value={password}
						onChangeText={(text) => {
							setPassword(text);
							setPasswordError(undefined);
						}}
						error={passwordError}
						placeholder="Contraseña"
						autoFocus
						onSubmitEditing={confirm}
						flush
						secureTextEntry
					/>
					<SheetActions cancelTitle="Cancelar" onCancel={() => setAsking(false)} confirmTitle="Confirmar" onConfirm={confirm} loading={busy} disabled={busy} notice={notice} />
				</View>
			</AnimatedModal>
		</>
	);
};

const styles = StyleSheet.create({
	sheet: { padding: Spacing.lg, gap: Spacing.sm },
	title: { fontSize: FontSize.xl, fontWeight: FontWeight.bold },
});
