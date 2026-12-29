import { InputField } from "@coco/shared/components/InputField";
import { BottomNotice } from "@coco/shared/components/StickyFooter";
import { useFormErrors } from "@coco/shared/hooks/useFormErrors";
import { useEffect, useState } from "react";
import {
	StyleSheet,
	View,
	TouchableOpacity,
	KeyboardAvoidingView,
	Platform,
	ScrollView,
} from "react-native";
import { Text } from "@coco/shared/components/Typography";
import { CocoWordmark, GoogleButton, AppleButton, PrimaryButton, BiometricLoginCard, FadeSlide, useQuickLogin } from "@coco/shared/components";
import {
	FontSize,
	FontWeight,
	Spacing,
} from "@coco/shared/config/theme";
import { useTheme } from "@coco/shared/hooks";
import { useAppStore } from "@coco/shared/hooks/useAppStore";
import { useDialog, useSupabaseContext } from "@coco/shared/providers";
import { useFormKeys } from "@coco/shared/hooks/useFormKeys";
import { StatusBar } from "expo-status-bar";
import { AccessModeSelector } from "@/components/AccessModeSelector";
import { EmployeeAccess } from "@/screens/Access/EmployeeAccess";
import { SecondaryButton } from "@coco/shared/components/SecondaryButton";
import { useIsTablet } from "@coco/shared/hooks/useIsTablet";
import { AuthHeader } from "@coco/shared/components/AuthFrame";

interface LoginProps {
	onRegister: () => void;
	onForgotPassword: () => void;
	onConfirmEmail: (email: string, password: string) => void;
	/** Poner este aparato como pantalla de cocina (sin cuenta). */
	onKitchen: () => void;
}

export const LoginScreen: React.FC<LoginProps> = ({
	onRegister,
	onForgotPassword,
	onConfirmEmail,
	onKitchen,
}) => {
	const [email, setEmail] = useState("");
	const [password, setPassword] = useState("");
	const [errors, setErrors] = useState<{ email?: string; password?: string }>({});
	const { colors, isDark } = useTheme();
	const { showDialog } = useDialog();
	const validation = useFormErrors();
	const keys = useFormKeys();
	const [loading, setLoading] = useState(false);
	const { quickLogin, otherAccount, setOtherAccount } = useQuickLogin();
	const supabase = useSupabaseContext();
	const { authError, setAuthError } = useAppStore();
	const isTablet = useIsTablet();
	// Como empleado se entra con un código; con correo, quien ya tenía cuenta.
	const staff = useAppStore((s) => s.accessMode === "staff");
	const [withAccount, setWithAccount] = useState(false);
	const byCode = staff && !withAccount;

	// Motivo por el que useSessionBootstrap cerró la sesión (cuenta de otra app).
	useEffect(() => {
		if (!authError) return;
		validation.notice.show("error", authError);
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
		validation.report(found);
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

			// ¡Listo! No hacemos nada más aquí.
			// El listener de App.tsx captará la sesión y hará el resto.
		} catch (error: any) {
			console.error(error);
			let errorMessage = "Revisa tus datos o regístrate.";

			if (error.message === "Invalid login credentials") {
				errorMessage = "El correo o la contraseña son incorrectos. Si te registraste con Google o Apple, usa su botón.";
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

			validation.notice.show("error", errorMessage);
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

				{isTablet ? <AuthHeader role="business" title="Iniciar sesión" /> : <CocoWordmark width={200} color={colors.businessBg} label="Negocios" />}

				{quickLogin && !byCode ? (
					<View style={styles.inputContainer}>
						<BiometricLoginCard onOther={() => setOtherAccount(true)} onRegister={onRegister} />
					</View>
				) : (
				<FadeSlide animate={otherAccount} style={styles.inputContainer}>
					<Text style={[styles.modeLabel, { color: colors.textSecondaryLight }]}>Entrar como</Text>
					<AccessModeSelector />
					<View style={{ height: Spacing.lg }} />
					{byCode ? (
						<>
							<EmployeeAccess />
							<TouchableOpacity style={styles.forgotBtn} onPress={() => setWithAccount(true)} accessibilityRole="button">
								<Text style={[styles.link, { color: colors.businessBg }]}>Entrar con mi cuenta</Text>
							</TouchableOpacity>
							<View style={[styles.kitchen, { borderColor: colors.borderLight }]}>
								<SecondaryButton title="Usar como pantalla de cocina" onPress={onKitchen} />
							</View>
						</>
					) : (
					<>
					{staff && (
						<TouchableOpacity style={styles.forgotBtn} onPress={() => setWithAccount(false)} accessibilityRole="button">
							<Text style={[styles.link, { color: colors.businessBg }]}>Entrar con un código</Text>
						</TouchableOpacity>
					)}
					<InputField
						placeholder="Correo electrónico"
						value={email}
						onChangeText={(v) => {
							setEmail(v);
							if (errors.email) setErrors((e) => ({ ...e, email: undefined }));
						}}
						autoCapitalize="none"
						keyboardType="email-address"
						maxLength={254}
						{...keys.next(0)}
						flush
						error={errors.email}
					/>
					<InputField
						placeholder="Contraseña"
						value={password}
						onChangeText={(v) => {
							setPassword(v);
							if (errors.password) setErrors((e) => ({ ...e, password: undefined }));
						}}
						maxLength={72}
						{...keys.last(1, handleLogin, loading)}
						flush
						secureTextEntry
						error={errors.password}
					/>

					<BottomNotice notice={validation.notice} />
					<PrimaryButton
						title="Iniciar sesión"
						onPress={handleLogin}
						loading={loading}
					/>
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

					<View style={styles.dividerContainer}>
						<View
							style={[
								styles.line,
								{ backgroundColor: colors.borderLight },
							]}
						/>
						<Text
							style={[
								styles.dividerText,
								{ color: colors.textSecondaryLight },
							]}
						>
							o
						</Text>
						<View
							style={[
								styles.line,
								{ backgroundColor: colors.borderLight },
							]}
						/>
					</View>

					<GoogleButton />
					<AppleButton />

					<TouchableOpacity
						style={styles.registerBtn}
						onPress={onRegister}
					>
						<Text
							style={[styles.link, { color: colors.businessBg }]}
						>
							¿No tienes cuenta? Regístrate
						</Text>
					</TouchableOpacity>
					</>
					)}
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
	inputContainer: { width: "100%", maxWidth: 420 },
	modeLabel: { fontSize: FontSize.sm, fontWeight: FontWeight.semibold, marginBottom: Spacing.xs, paddingLeft: Spacing.xs },
	dividerContainer: {
		flexDirection: "row",
		alignItems: "center",
		marginVertical: Spacing.lg,
	},
	line: { flex: 1, height: StyleSheet.hairlineWidth },
	dividerText: { paddingHorizontal: Spacing.md, fontSize: FontSize.sm },
	forgotBtn: { alignSelf: "center", paddingVertical: Spacing.sm },
	link: { fontSize: FontSize.sm, fontWeight: FontWeight.semibold },
	registerBtn: { marginTop: Spacing.xl, alignItems: "center" },
	kitchen: { borderTopWidth: 1, marginTop: Spacing.md, paddingTop: Spacing.md },
});
