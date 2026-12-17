import { useState } from "react";
import {
	StyleSheet,
	View,
	TouchableOpacity,
	ScrollView,
	KeyboardAvoidingView,
	Platform,
} from "react-native";
import { Text, TextInput } from "@coco/shared/components/Typography";
import {
	CocoWordmark,
	FieldError,
	PrimaryButton,
	PasswordInput,
} from "@coco/shared/components";
import {
	BorderRadius,
	FontSize,
	FontWeight,
	Spacing,
} from "@coco/shared/config/theme";
import { useTheme } from "@coco/shared/hooks/useTheme";
import { useDialog, useSupabaseContext } from "@coco/shared/providers";
import { useFormKeys } from "@coco/shared/hooks/useFormKeys";
import { StatusBar } from "expo-status-bar";

export const RegisterScreen = ({
	onBack,
	onConfirmEmail,
}: {
	onBack: () => void;
	onConfirmEmail: (email: string, password: string) => void;
}) => {
	const [email, setEmail] = useState("");
	const [password, setPassword] = useState("");
	const [errors, setErrors] = useState<{ email?: string; password?: string }>({});
	const [loading, setLoading] = useState(false);
	const supabase = useSupabaseContext();
	const { colors, isDark } = useTheme();
	const fieldColors = {
		backgroundColor: colors.inputBg,
		color: colors.textPrimaryLight,
	};
	const { showDialog } = useDialog();
	const keys = useFormKeys();

	const handleRegister = async () => {
		const cleanEmail = email.trim();
		setLoading(true);
		const found: { email?: string; password?: string } = {};
		if (cleanEmail === "") found.email = "Escribe tu correo electrónico.";
		else if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanEmail)) found.email = "Revisa el formato del correo (ej. nombre@correo.com).";
		if (password === "") found.password = "Escribe una contraseña.";
		else if (password.length < 6) found.password = "La contraseña debe tener al menos 6 caracteres.";
		setErrors(found);
		if (found.email || found.password) {
			setLoading(false);
			return;
		}


		try {
			const { data, error } = await supabase.auth.signUp({
				email: cleanEmail,
				password: password,
				options: {
					data: { role: "business" },
					emailRedirectTo: "https://coco.mannlex21.dev/correo-confirmado",
				},
			});
			if (error) throw error;
			// Con un correo ya registrado Supabase no avisa: devuelve un usuario sin identidades.
			if (data.user && (data.user.identities?.length ?? 0) === 0) throw new Error("User already registered");
			// Con «Confirm email» activo no hay sesión hasta confirmar: se espera a que abra el enlace del correo.
			if (!data.session) {
				onConfirmEmail(cleanEmail, password);
				return;
			}
			showDialog({
				title: "¡Éxito!",
				message: "Cuenta creada",
				intent: "success",
			});
		} catch (error: any) {
			console.error(error);

			let errorMessage = "Ocurrió un problema al registrarte.";

			if (error.message === "User already registered") {
				showDialog({
					title: "Correo ya registrado",
					message: "Este correo ya tiene una cuenta. Inicia sesión con tu contraseña o, si te registraste con Google, con «Continuar con Google».",
					type: "options",
					intent: "info",
					confirmText: "Iniciar sesión",
					cancelText: "Cerrar",
					onConfirm: onBack,
				});
				return;
			} else if (
				error.message ===
				"Unable to validate email address: invalid format"
			) {
				errorMessage = "El formato del correo es inválido.";
			} else if (error.status === 429) {
				errorMessage =
					"Demasiados intentos. Por favor intenta más tarde.";
			}

			showDialog({
				title: "Error",
				message: errorMessage,
				intent: "error",
			});
		} finally {
			setLoading(false);
		}
	};

	return (
		<KeyboardAvoidingView
			behavior={Platform.OS === "ios" ? "padding" : undefined}
			style={[styles.flex, { backgroundColor: colors.backgroundLight }]}
		>
			<ScrollView
				contentContainerStyle={styles.container}
				keyboardShouldPersistTaps="handled"
				showsVerticalScrollIndicator={false}
			>
				<StatusBar style={isDark ? "light" : "dark"} animated={true} />
				<CocoWordmark width={200} color={colors.businessBg} />
				<Text
					style={[styles.title, { color: colors.textPrimaryLight }]}
				>
					Crear cuenta
				</Text>

				<View style={styles.inputContainer}>
					<TextInput
						style={[styles.input, fieldColors]}
						placeholder="Correo electrónico"
						placeholderTextColor={colors.textSecondaryLight}
						value={email}
						onChangeText={(v) => {
							setEmail(v);
							if (errors.email) setErrors((e) => ({ ...e, email: undefined }));
						}}
						autoCapitalize="none"
						keyboardType="email-address"
						maxLength={254}
						{...keys.next(0)}
					/>
					<FieldError message={errors.email} />
					<PasswordInput
						style={[styles.input, fieldColors]}
						placeholder="Contraseña (6+ caracteres)"
						placeholderTextColor={colors.textSecondaryLight}
						value={password}
						onChangeText={(v) => {
							setPassword(v);
							if (errors.password) setErrors((e) => ({ ...e, password: undefined }));
						}}
						maxLength={72}
						{...keys.last(1, handleRegister, loading)}
					/>
					<FieldError message={errors.password} />

					<PrimaryButton
						title="Crear cuenta"
						onPress={handleRegister}
						loading={loading}
					/>

					<TouchableOpacity style={styles.backBtn} onPress={onBack}>
						<Text
							style={[
								styles.backText,
								{ color: colors.businessBg },
							]}
						>
							Regresar a iniciar sesión
						</Text>
					</TouchableOpacity>
				</View>
			</ScrollView>
		</KeyboardAvoidingView>
	);
};

const styles = StyleSheet.create({
	flex: { flex: 1 },
	container: {
		flexGrow: 1,
		alignItems: "center",
		justifyContent: "center",
		padding: Spacing.lg,
	},
	title: {
		fontSize: FontSize.xl,
		fontWeight: FontWeight.bold,
		marginTop: Spacing.md,
		marginBottom: Spacing.lg,
	},
	inputContainer: { width: "100%", maxWidth: 420 },
	input: {
		borderRadius: BorderRadius.md,
		height: 48,
		paddingHorizontal: Spacing.md,
		marginBottom: Spacing.sm,
		fontSize: FontSize.md,
	},
	backBtn: { marginTop: Spacing.xl, alignItems: "center" },
	backText: { fontSize: FontSize.sm, fontWeight: FontWeight.semibold },
});
