import { useState } from "react";
import {
	View,
	StyleSheet,
} from "react-native";
import { Text } from "@coco/shared/components/Typography";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useTheme } from "@coco/shared/hooks/useTheme";
import { FontSize, Spacing } from "@coco/shared/config/theme";
import {
	ScreenHeader,
	InputField,
	PrimaryButton,
} from "@coco/shared/components";
import { useUser } from "@coco/shared/hooks";
import { useDialog } from "@coco/shared/providers";

export const ChangePasswordScreen = ({ navigation }: any) => {
	const { colors } = useTheme();
	const insets = useSafeAreaInsets();
	const { showDialog } = useDialog();
	const { changePassword } = useUser();
	const [current, setCurrent] = useState("");
	const [password, setPassword] = useState("");
	const [confirm, setConfirm] = useState("");
	const [loading, setLoading] = useState(false);

	const handleSave = async () => {
		if (!current) {
			return showDialog({
				title: "Falta la contraseña actual",
				message:
					"Escribe tu contraseña actual para confirmar el cambio.",
				intent: "error",
			});
		}
		if (password.length < 6) {
			return showDialog({
				title: "Contraseña muy corta",
				message: "Debe tener al menos 6 caracteres.",
				intent: "error",
			});
		}
		if (password !== confirm) {
			return showDialog({
				title: "No coinciden",
				message: "Las dos contraseñas deben ser iguales.",
				intent: "error",
			});
		}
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
				<Text style={{ color: colors.textSecondaryLight }}>
					Elige una contraseña nueva de al menos 6 caracteres.
				</Text>
				<InputField
					label="Contraseña actual"
					value={current}
					onChangeText={setCurrent}
					secureTextEntry
					autoCapitalize="none"
					editable={!loading}
				/>
				<InputField
					label="Nueva contraseña"
					value={password}
					onChangeText={setPassword}
					secureTextEntry
					autoCapitalize="none"
					editable={!loading}
				/>
				<InputField
					label="Repite la contraseña"
					value={confirm}
					onChangeText={setConfirm}
					secureTextEntry
					autoCapitalize="none"
					editable={!loading}
				/>
				<PrimaryButton
					title="Guardar contraseña"
					onPress={handleSave}
					loading={loading}
					marginBottom={insets.bottom}
				/>
			</View>
		</View>
	);
};

const styles = StyleSheet.create({
	content: { padding: Spacing.md, gap: Spacing.sm },
});
