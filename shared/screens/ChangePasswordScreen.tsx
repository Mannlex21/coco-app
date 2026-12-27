import { PASSWORD_HINT, passwordProblem } from "@coco/shared/utils/password";
import { PasswordStrength } from "@coco/shared/components/PasswordStrength";
import { useFormErrors } from "@coco/shared/hooks/useFormErrors";
import { SoftKeyboardAvoidingView } from "@coco/shared/components/SoftKeyboardAvoidingView";
import { useState } from "react";
import {
	View,
	StyleSheet,
} from "react-native";
import { Text } from "@coco/shared/components/Typography";
import { useAppStore } from "@coco/shared/hooks/useAppStore";
import { useTheme } from "@coco/shared/hooks/useTheme";
import { FontSize, Spacing } from "@coco/shared/config/theme";
import {
	ScreenHeader,
	InputField,
	FloatingSaveButton,
} from "@coco/shared/components";
import { useUser, useHasPassword } from "@coco/shared/hooks";
import { useDialog } from "@coco/shared/providers";
import { useFormKeys } from "@coco/shared/hooks/useFormKeys";
import { FormSection } from "@coco/shared/components/FormHeadings";

export const ChangePasswordScreen = ({ navigation }: any) => {
	// En Admin esta pantalla es una opción del menú; en las demás se entra desde Mi Perfil.
	const isAdmin = useAppStore((s) => s.appRole === "admin");
	const { colors } = useTheme();
	const { showDialog } = useDialog();
	const validation = useFormErrors();
	const { changePassword } = useUser();
	const hasPassword = useHasPassword();
	const keys = useFormKeys();
	const [current, setCurrent] = useState("");
	const [password, setPassword] = useState("");
	const [confirm, setConfirm] = useState("");
	const [loading, setLoading] = useState(false);
	const [errors, setErrors] = useState<{ current?: string; password?: string; confirm?: string }>({});
	const edit = (key: keyof typeof errors, set: (v: string) => void) => (v: string) => {
		set(v);
		if (errors[key]) setErrors((e) => ({ ...e, [key]: undefined }));
	};

	const handleSave = async () => {
		const found: typeof errors = {};
		if (!current) found.current = "Escribe tu contraseña actual";
		if (passwordProblem(password)) found.password = passwordProblem(password)!;
		if (password !== confirm) found.confirm = "Las contraseñas no coinciden";
		setErrors(found);
		if (!validation.report(found)) return;
		setLoading(true);
		try {
			await changePassword(current, password);
			showDialog({
				title: "Contraseña actualizada",
				message: "Tu contraseña se cambió correctamente.",
				intent: "success",
				onConfirm: () => navigation.goBack(),
			});
		} catch (error: any) {
			validation.notice.show("error", error?.message ?? "No se pudo cambiar. Inténtalo de nuevo.");
		} finally {
			setLoading(false);
		}
	};

	return (
		<SoftKeyboardAvoidingView style={{ flex: 1, backgroundColor: colors.backgroundLight }}>
			<ScreenHeader
				step={!isAdmin}
				title="Cambiar contraseña"
				onBack={() => navigation.goBack()}
				fontSizeTitle={FontSize.xl}
			/>
			<View style={styles.content}>
				{hasPassword === false ? (
					// Las entradas se ocultan para cuentas solo de Google; esto cubre un acceso directo a la ruta.
					<Text style={{ color: colors.textSecondaryLight }}>
						Tu cuenta entra con Google o Apple y no tiene contraseña de Coco.
					</Text>
				) : (
				<FormSection title="Contraseña">
				<View>
				<InputField
					flush
					label="Contraseña actual"
					value={current}
					onChangeText={edit("current", setCurrent)}
					error={errors.current}
					maxLength={72}
					secureTextEntry
					autoCapitalize="none"
					editable={!loading}
					{...keys.next(0)}
				/>
				<InputField
					flush
					label="Nueva contraseña"
					hint={PASSWORD_HINT}
					value={password}
					onChangeText={edit("password", setPassword)}
					error={errors.password}
					maxLength={72}
					secureTextEntry
					autoCapitalize="none"
					editable={!loading}
					{...keys.next(1)}
				/>
				<PasswordStrength password={password} />
				<InputField
					flush
					label="Repite la contraseña"
					value={confirm}
					onChangeText={edit("confirm", setConfirm)}
					error={errors.confirm}
					maxLength={72}
					secureTextEntry
					autoCapitalize="none"
					editable={!loading}
					{...keys.last(2, handleSave, loading)}
				/>
				</View>
				</FormSection>
				)}
			</View>
			{hasPassword !== false && (
				<FloatingSaveButton notice={validation.notice} title="Guardar contraseña" onPress={handleSave} loading={loading} />
			)}
		</SoftKeyboardAvoidingView>
	);
};

const styles = StyleSheet.create({
	content: { padding: Spacing.md, gap: Spacing.sm },
});
