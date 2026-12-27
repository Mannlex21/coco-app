import { PASSWORD_HINT, passwordProblem } from "@coco/shared/utils/password";
import { PasswordStrength } from "@coco/shared/components/PasswordStrength";
import { InputField } from "@coco/shared/components/InputField";
import { BottomNotice } from "@coco/shared/components/StickyFooter";
import { useFormErrors } from "@coco/shared/hooks/useFormErrors";
import { useState } from "react";
import {
	StyleSheet,
	View,
	TouchableOpacity,
	KeyboardAvoidingView,
	Platform,
	ScrollView,
} from "react-native";
import { Text } from "@coco/shared/components/Typography";
import { CocoWordmark, PrimaryButton } from "@coco/shared/components";
import {
	FontSize,
	FontWeight,
	Spacing,
} from "@coco/shared/config/theme";
import { useTheme } from "@coco/shared/hooks";
import { useDialog, useSupabaseContext } from "@coco/shared/providers";
import { useFormKeys } from "@coco/shared/hooks/useFormKeys";
import { StatusBar } from "expo-status-bar";

interface Props {
	/** El logo ya está al lado (panel de marca en pantalla ancha). */
	hideBrand?: boolean;
	role: "business" | "driver" | "client" | "admin";
	onBack: () => void;
}

// Recuperar contraseña con un código de 6 dígitos enviado al correo.
// (Requiere que la plantilla "Reset Password" de Supabase incluya {{ .Token }}.)
export const ForgotPasswordScreen: React.FC<Props> = ({ role, onBack, hideBrand }) => {
	const supabase = useSupabaseContext();
	const { colors, isDark } = useTheme();
	const accent =
		role === "driver"
			? colors.driverBg
			: role === "client"
				? colors.clientBg
				: role === "admin"
					? colors.adminBg
					: colors.businessBg;
	const keys = useFormKeys();
	const [step, setStep] = useState<"email" | "code">("email");
	const [email, setEmail] = useState("");
	const [code, setCode] = useState("");
	const [password, setPassword] = useState("");
	const [loading, setLoading] = useState(false);
	const validation = useFormErrors();

	const fail = (message: string) => validation.notice.show("error", message);
	const { errorOf, validate } = validation.check(
		step === "email"
			? { email: !email.trim() && "Escribe tu correo electrónico" }
			: {
					code: code.trim().length < 6 && "Escribe el código del correo",
					password: passwordProblem(password),
				},
	);

	const sendCode = async () => {
		const clean = email.trim();
		if (!validate()) return;
		setLoading(true);
		try {
			const { error } = await supabase.auth.resetPasswordForEmail(clean);
			if (error) throw error;
			setStep("code");
		} catch (e: any) {
			fail(
				e?.status === 429
					? "Espera un momento antes de pedir otro código."
					: "No pudimos enviar el código. Inténtalo de nuevo.",
			);
		} finally {
			setLoading(false);
		}
	};

	const resetPassword = async () => {
		if (!validate()) return;
		setLoading(true);
		try {
			const { error: verifyError } = await supabase.auth.verifyOtp({
				email: email.trim(),
				token: code.trim(),
				type: "recovery",
			});
			if (verifyError) throw verifyError;
			// verifyOtp inicia sesión: ahora sí se puede poner la contraseña nueva.
			const { error } = await supabase.auth.updateUser({ password });
			if (error) throw error;
			// El listener de sesión entra a la app solo.
		} catch (e: any) {
			fail(
				/expired|invalid/i.test(e?.message ?? "")
					? "El código es incorrecto o ya venció. Pide uno nuevo."
					: (e?.message ?? "No se pudo cambiar la contraseña."),
			);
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
				<StatusBar style={isDark ? "light" : "dark"} animated />
				{!hideBrand && <CocoWordmark width={200} color={accent} />}
				<Text
					style={[styles.title, { color: colors.textPrimaryLight }]}
				>
					Recuperar contraseña
				</Text>
				<View style={styles.inputContainer}>
					<Text
						style={[
							styles.hint,
							{ color: colors.textSecondaryLight },
						]}
					>
						{step === "email"
							? "Te enviaremos un código a tu correo para crear una contraseña nueva."
							: `Escribe el código que enviamos a ${email.trim()} y tu contraseña nueva.`}
					</Text>
					{step === "email" ? (
						<View>
							<InputField
								placeholder="Correo electrónico"
								value={email}
								onChangeText={setEmail}
								autoCapitalize="none"
								keyboardType="email-address"
								{...keys.last(0, sendCode, loading)}
								flush
								error={errorOf("email")}
							/>
						</View>
					) : (
						<>
							<InputField
								placeholder="Código de 6 dígitos"
								value={code}
								onChangeText={setCode}
								keyboardType="number-pad"
								maxLength={8}
								{...keys.next(0)}
								flush
								error={errorOf("code")}
							/>
							<InputField
								placeholder="Contraseña nueva"
								hint={PASSWORD_HINT}
								value={password}
								onChangeText={setPassword}
								autoCapitalize="none"
								{...keys.last(1, resetPassword, loading)}
								flush
								secureTextEntry
								error={errorOf("password")}
							/>
							<PasswordStrength password={password} />
						</>
					)}
					<BottomNotice notice={validation.notice} />
					<PrimaryButton
						title={
							step === "email"
								? "Enviar código"
								: "Cambiar contraseña"
						}
						onPress={step === "email" ? sendCode : resetPassword}
						loading={loading}
						style={{ backgroundColor: accent }}
					/>
					{step === "code" && (
						<TouchableOpacity
							style={styles.link}
							onPress={sendCode}
						>
							<Text style={[styles.linkText, { color: accent }]}>
								Reenviar código
							</Text>
						</TouchableOpacity>
					)}
					<TouchableOpacity style={styles.link} onPress={onBack}>
						<Text
							style={[
								styles.linkText,
								{ color: colors.textSecondaryLight },
							]}
						>
							Volver a iniciar sesión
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
	hint: {
		marginBottom: Spacing.md,
		textAlign: "center",
		fontSize: FontSize.md,
	},
	link: { marginTop: Spacing.lg, alignItems: "center" },
	linkText: { fontSize: FontSize.sm, fontWeight: FontWeight.semibold },
});
