import { useState } from "react";
import {
	StyleSheet,
	Text,
	View,
	TextInput,
	TouchableOpacity,
	KeyboardAvoidingView,
	Platform,
	ActivityIndicator,
} from "react-native";
import { CocoLogo } from "@coco/shared/components";
import {
	BorderRadius,
	FontSize,
	FontWeight,
	Shadow,
	Spacing,
	Colors,
} from "@coco/shared/config/theme";
import { useTheme } from "@coco/shared/hooks";
import { useDialog, useSupabaseContext } from "@coco/shared/providers";
import { StatusBar } from "expo-status-bar";

interface Props {
	role: "business" | "driver";
	onBack: () => void;
}

// Recuperar contraseña con un código de 6 dígitos enviado al correo.
// (Requiere que la plantilla "Reset Password" de Supabase incluya {{ .Token }}.)
export const ForgotPasswordScreen: React.FC<Props> = ({ role, onBack }) => {
	const supabase = useSupabaseContext();
	const { colors } = useTheme();
	const accent = role === "driver" ? colors.driverBg : colors.businessBg;
	const { showDialog } = useDialog();
	const [step, setStep] = useState<"email" | "code">("email");
	const [email, setEmail] = useState("");
	const [code, setCode] = useState("");
	const [password, setPassword] = useState("");
	const [loading, setLoading] = useState(false);

	const fail = (message: string) =>
		showDialog({ title: "Error", message, intent: "error" });

	const sendCode = async () => {
		const clean = email.trim();
		if (!clean) return fail("Escribe tu correo electrónico.");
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
		if (code.trim().length < 6)
			return fail("Escribe el código del correo.");
		if (password.length < 6)
			return fail("La contraseña debe tener al menos 6 caracteres.");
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
			behavior={Platform.OS === "ios" ? "padding" : "height"}
			style={[styles.container, { backgroundColor: accent }]}
		>
			<StatusBar style="light" animated />
			<CocoLogo variant={role} />
			<Text style={styles.title}>
				{role === "driver" ? "Coco Driver" : "Coco"}
			</Text>
			<View style={styles.inputContainer}>
				<Text style={styles.hint}>
					{step === "email"
						? "Te enviaremos un código a tu correo para crear una contraseña nueva."
						: `Escribe el código que enviamos a ${email.trim()} y tu contraseña nueva.`}
				</Text>
				{step === "email" ? (
					<TextInput
						style={styles.input}
						placeholder="Correo electrónico"
						placeholderTextColor="rgba(255,255,255,0.7)"
						value={email}
						onChangeText={setEmail}
						autoCapitalize="none"
						keyboardType="email-address"
					/>
				) : (
					<>
						<TextInput
							style={styles.input}
							placeholder="Código de 6 dígitos"
							placeholderTextColor="rgba(255,255,255,0.7)"
							value={code}
							onChangeText={setCode}
							keyboardType="number-pad"
							maxLength={8}
						/>
						<TextInput
							style={styles.input}
							placeholder="Contraseña nueva"
							placeholderTextColor="rgba(255,255,255,0.7)"
							secureTextEntry
							value={password}
							onChangeText={setPassword}
							autoCapitalize="none"
						/>
					</>
				)}
				<TouchableOpacity
					style={styles.button}
					onPress={step === "email" ? sendCode : resetPassword}
					disabled={loading}
				>
					{loading ? (
						<ActivityIndicator color={accent} />
					) : (
						<Text
							style={[
								styles.buttonText,
								{ color: accent },
							]}
						>
							{step === "email"
								? "Enviar código"
								: "Cambiar contraseña"}
						</Text>
					)}
				</TouchableOpacity>
				{step === "code" && (
					<TouchableOpacity style={styles.link} onPress={sendCode}>
						<Text style={styles.linkText}>Reenviar código</Text>
					</TouchableOpacity>
				)}
				<TouchableOpacity style={styles.link} onPress={onBack}>
					<Text style={styles.linkText}>Volver a iniciar sesión</Text>
				</TouchableOpacity>
			</View>
		</KeyboardAvoidingView>
	);
};

const styles = StyleSheet.create({
	container: {
		flex: 1,
		alignItems: "center",
		justifyContent: "center",
		padding: Spacing.lg,
	},
	title: {
		fontSize: FontSize.hero,
		fontWeight: FontWeight.black,
		color: Colors.light.backgroundLight,
		marginBottom: Spacing.xl,
		letterSpacing: 2,
	},
	inputContainer: { width: "100%" },
	hint: {
		color: Colors.light.backgroundLight,
		opacity: 0.9,
		marginBottom: Spacing.md,
		textAlign: "center",
	},
	input: {
		backgroundColor: "rgba(255,255,255,0.15)",
		borderRadius: BorderRadius.md,
		padding: Spacing.md,
		color: Colors.light.backgroundLight,
		marginBottom: Spacing.sm,
		fontSize: FontSize.md,
		borderWidth: 1,
		borderColor: "rgba(255,255,255,0.2)",
	},
	button: {
		backgroundColor: Colors.light.backgroundLight,
		padding: Spacing.md,
		borderRadius: BorderRadius.md,
		alignItems: "center",
		marginTop: Spacing.sm,
		...Shadow.md,
	},
	buttonText: { fontWeight: FontWeight.bold, fontSize: FontSize.lg },
	link: { marginTop: Spacing.lg, alignItems: "center" },
	linkText: {
		color: Colors.light.backgroundLight,
		fontWeight: FontWeight.semibold,
		opacity: 0.9,
		textDecorationLine: "underline",
	},
});
