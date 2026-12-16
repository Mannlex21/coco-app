import { useState } from "react";
import {
	View,
	StyleSheet,
} from "react-native";
import { Text } from "@coco/shared/components/Typography";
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

export const ChangePasswordScreen = ({ navigation }: any) => {
	const { colors } = useTheme();
	const { showDialog } = useDialog();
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
		if (!current) found.current = "Escribe tu contraseña actual para confirmar el cambio.";
		if (password.length < 6) found.password = "Debe tener al menos 6 caracteres.";
		if (password !== confirm) found.confirm = "Las dos contraseñas deben ser iguales.";
		setErrors(found);
		if (Object.keys(found).length > 0) return;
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
			showDialog({
				title: "No se pudo cambiar",
				message: error?.message ?? "Inténtalo de nuevo.",
				intent: "error",
			});
		} finally {
			setLoading(false);
		}
	};

	return (
		<View style={{ flex: 1, backgroundColor: colors.backgroundLight }}>
			<ScreenHeader
				title="Cambiar contraseña"
				onBack={() => navigation.goBack()}
				fontSizeTitle={FontSize.xl}
			/>
			<View style={styles.content}>
				{hasPassword === false ? (
					// Las entradas se ocultan para cuentas solo de Google; esto cubre un acceso directo a la ruta.
					<Text style={{ color: colors.textSecondaryLight }}>
						Tu cuenta entra con Google y no tiene contraseña de Coco.
					</Text>
				) : (
				<>
				<Text style={{ color: colors.textSecondaryLight }}>
					Elige una contraseña nueva de al menos 6 caracteres.
				</Text>
				<InputField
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
					label="Nueva contraseña"
					value={password}
					onChangeText={edit("password", setPassword)}
					error={errors.password}
					maxLength={72}
					secureTextEntry
					autoCapitalize="none"
					editable={!loading}
					{...keys.next(1)}
				/>
				<InputField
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
				</>
				)}
			</View>
			{hasPassword !== false && (
				<FloatingSaveButton title="Guardar contraseña" onPress={handleSave} loading={loading} />
			)}
		</View>
	);
};

const styles = StyleSheet.create({
	content: { padding: Spacing.md, gap: Spacing.sm },
});
