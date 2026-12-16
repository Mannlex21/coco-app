import { useEffect, useState } from "react";
import {
	StyleSheet,
	View,
	TouchableOpacity,
	KeyboardAvoidingView,
	Platform,
	ScrollView,
} from "react-native";
import { Text, TextInput } from "@coco/shared/components/Typography";
import {
	CocoWordmark,
	FieldError,
	GoogleButton,
	PrimaryButton,
	PasswordInput,
	BiometricLoginCard,
	FadeSlide,
	useQuickLogin,
} from "@coco/shared/components";
import {
	BorderRadius,
	FontSize,
	FontWeight,
	Spacing,
} from "@coco/shared/config/theme";
import { useTheme } from "@coco/shared/hooks";
import { useAppStore } from "@coco/shared/hooks/useAppStore";
import { useBiometricStore } from "@coco/shared/hooks/useBiometricLock";
import { useDialog, useSupabaseContext } from "@coco/shared/providers";
import { useFormKeys } from "@coco/shared/hooks/useFormKeys";
import { StatusBar } from "expo-status-bar";

interface LoginProps {
	onRegister: () => void;
	onForgotPassword: () => void;
	onConfirmEmail: (email: string, password: string) => void;
}

export const LoginScreen: React.FC<LoginProps> = ({ onRegister, onForgotPassword, onConfirmEmail }) => {
	const [email, setEmail] = useState("");
	const [password, setPassword] = useState("");
	const [errors, setErrors] = useState<{ email?: string; password?: string }>({});
	const { colors, isDark } = useTheme();
	const fieldColors = {
		backgroundColor: colors.inputBg,
		color: colors.textPrimaryLight,
	};
	const { showDialog } = useDialog();
	const keys = useFormKeys();
	const [loading, setLoading] = useState(false);
	const { quickLogin, otherAccount, setOtherAccount } = useQuickLogin();
	const supabase = useSupabaseContext();
	const { authError, setAuthError } = useAppStore();

	// Motivo por el que useSessionBootstrap cerró la sesión (cuenta de otra app).
	useEffect(() => {
		if (!authError) return;
		const requested = authError.startsWith("Solicitud enviada");
		showDialog({
			title: requested ? "Solicitud enviada" : "Error",
			message: authError,
			intent: requested ? "info" : "error",
		});
		setAuthError(null);
	}, [authError, showDialog, setAuthError]);

	const handleLogin = async () => {
		const cleanEmail = email.trim();
		setLoading(true);

		const found: { email?: string; password?: string } = {};
		if (cleanEmail === "") found.email = "Escribe tu correo electrónico.";
		else if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanEmail)) found.email = "Revisa el formato del correo (ej. nombre@correo.com).";
		if (password === "") found.password = "Escribe tu contraseña.";
		setErrors(found);
		if (found.email || found.password) {
			setLoading(false);
			return;
		}

		try {
			// 1. Autenticamos en Supabase
			const { error } = await supabase.auth.signInWithPassword({
				email: cleanEmail,
				password: password,
			});

			if (error) throw error;
			// Acaba de poner la contraseña: no se pide también la huella.
			useBiometricStore.getState().unlock();

			// ¡Listo! No hacemos nada más aquí.
			// El listener de App.tsx captará la sesión y hará el resto.
		} catch (error: any) {
			console.error(error);
			let errorMessage = "Revisa tus datos e inténtalo de nuevo.";

			if (error.message === "Invalid login credentials") {
				errorMessage = "El correo o la contraseña son incorrectos. Si te registraste con Google, usa «Continuar con Google».";
			} else if (error.message === "Email not confirmed") {
				showDialog({
					title: "Confirma tu correo",
					message: "Tu cuenta aún no está activa. Te enviaremos un correo nuevo con el enlace para confirmarla.",
					type: "options",
					intent: "info",
					confirmText: "Confirmar ahora",
					cancelText: "Cerrar",
					onConfirm: () => onConfirmEmail(cleanEmail, password),
				});
				return;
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

				<CocoWordmark width={200} color={colors.adminBg} />
				<Text
					style={[
						styles.subtitle,
						{ color: colors.textSecondaryLight },
					]}
				>
					Administración
				</Text>

				{quickLogin ? (
					<View style={styles.inputContainer}>
						<BiometricLoginCard onOther={() => setOtherAccount(true)} onRegister={onRegister} />
					</View>
				) : (
				<FadeSlide animate={otherAccount} style={styles.inputContainer}>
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
						placeholder="Contraseña"
						placeholderTextColor={colors.textSecondaryLight}
						value={password}
						onChangeText={(v) => {
							setPassword(v);
							if (errors.password) setErrors((e) => ({ ...e, password: undefined }));
						}}
						maxLength={72}
						{...keys.last(1, handleLogin, loading)}
					/>
					<FieldError message={errors.password} />

					<TouchableOpacity
						style={styles.forgotBtn}
						onPress={onForgotPassword}
					>
						<Text
							style={[
								styles.link,
								{ color: colors.textSecondaryLight },
							]}
						>
							¿Olvidaste tu contraseña?
						</Text>
					</TouchableOpacity>

					<PrimaryButton
						title="Iniciar sesión"
						onPress={handleLogin}
						loading={loading}
					/>

					<View style={styles.dividerContainer}>
						<View style={[styles.line, { backgroundColor: colors.borderLight }]} />
						<Text style={[styles.dividerText, { color: colors.textSecondaryLight }]}>o</Text>
						<View style={[styles.line, { backgroundColor: colors.borderLight }]} />
					</View>

					<GoogleButton />

					<Text style={[styles.hint, { color: colors.textSecondaryLight }]}>
						¿Ya tienes cuenta de cliente, negocio o repartidor? Entra con ella: un administrador debe aprobar tu acceso.
					</Text>
					<TouchableOpacity style={styles.registerBtn} onPress={onRegister}>
						<Text style={[styles.link, { color: colors.adminBg }]}>
							¿No tienes cuenta? Regístrate
						</Text>
					</TouchableOpacity>
				</FadeSlide>
				)}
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
	subtitle: {
		fontSize: FontSize.sm,
		fontWeight: FontWeight.bold,
		letterSpacing: 1.8,
		textTransform: "uppercase",
		marginTop: Spacing.xs,
		marginBottom: Spacing.xl,
	},
	inputContainer: { width: "100%", maxWidth: 420 },
	input: {
		borderRadius: BorderRadius.md,
		height: 48,
		paddingHorizontal: Spacing.md,
		marginBottom: Spacing.sm,
		fontSize: FontSize.md,
	},
	dividerContainer: {
		flexDirection: "row",
		alignItems: "center",
		marginVertical: Spacing.lg,
	},
	line: { flex: 1, height: StyleSheet.hairlineWidth },
	dividerText: { paddingHorizontal: Spacing.md, fontSize: FontSize.sm },
	forgotBtn: { alignSelf: "flex-end", paddingVertical: Spacing.sm },
	link: { fontSize: FontSize.sm, fontWeight: FontWeight.semibold },
	registerBtn: { marginTop: Spacing.lg, alignItems: "center" },
	hint: { marginTop: Spacing.lg, textAlign: "center", fontSize: FontSize.sm },
});
