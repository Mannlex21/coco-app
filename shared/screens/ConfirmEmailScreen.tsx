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
import { CocoWordmark, PrimaryButton } from "@coco/shared/components";
import {
	BorderRadius,
	FontSize,
	FontWeight,
	Spacing,
} from "@coco/shared/config/theme";
import { useTheme } from "@coco/shared/hooks";
import { useDialog, useSupabaseContext } from "@coco/shared/providers";
import { StatusBar } from "expo-status-bar";

interface Props {
	role: "business" | "driver" | "client";
	email: string;
	/** Pide un código nuevo al abrir (cuando el usuario llega desde el acceso, sin acabar de registrarse). */
	resendOnMount?: boolean;
	onBack: () => void;
}

const RESEND_SECONDS = 60;

/**
 * Confirmar el correo con el código que llega al registrarse (plantilla «Confirm sign up» con {{ .Token }}).
 * verifyOtp inicia la sesión: el listener de sesión entra a la app solo, sin volver a escribir la contraseña.
 */
export const ConfirmEmailScreen: React.FC<Props> = ({ role, email, resendOnMount, onBack }) => {
	const supabase = useSupabaseContext();
	const { colors, isDark } = useTheme();
	const { showDialog } = useDialog();
	const accent =
		role === "driver" ? colors.driverBg : role === "client" ? colors.clientBg : colors.businessBg;
	const [code, setCode] = useState("");
	const [loading, setLoading] = useState(false);
	const [wait, setWait] = useState(resendOnMount ? 0 : RESEND_SECONDS);

	// Cuenta regresiva para poder reenviar (Supabase limita los envíos por correo).
	useEffect(() => {
		if (wait <= 0) return;
		const t = setTimeout(() => setWait((w) => w - 1), 1000);
		return () => clearTimeout(t);
	}, [wait]);

	const fail = (message: string) => showDialog({ title: "Error", message, intent: "error" });

	const resend = async (silent = false) => {
		setWait(RESEND_SECONDS);
		const { error } = await supabase.auth.resend({ type: "signup", email });
		if (error) {
			setWait(0);
			return fail(
				(error as any).status === 429
					? "Espera un momento antes de pedir otro código."
					: "No pudimos enviar el código. Inténtalo de nuevo.",
			);
		}
		if (!silent) showDialog({ title: "Código enviado", message: `Revisa ${email}.`, intent: "success" });
	};

	useEffect(() => {
		if (resendOnMount) resend(true);
		// eslint-disable-next-line react-hooks/exhaustive-deps
	}, []);

	const confirm = async () => {
		const token = code.replace(/\D/g, "");
		if (token.length < 6) return fail("Escribe el código del correo.");
		setLoading(true);
		try {
			const { error } = await supabase.auth.verifyOtp({ email, token, type: "signup" });
			if (error) throw error;
			// La sesión queda iniciada: el listener entra a la app.
		} catch (e: any) {
			fail(
				/expired|invalid/i.test(e?.message ?? "")
					? "El código es incorrecto o ya venció. Pide uno nuevo."
					: (e?.message ?? "No se pudo confirmar el correo."),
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
				<CocoWordmark width={200} color={accent} />
				<Text style={[styles.title, { color: colors.textPrimaryLight }]}>Confirma tu correo</Text>
				<View style={styles.inputContainer}>
					<Text style={[styles.hint, { color: colors.textSecondaryLight }]}>
						{`Te enviamos un código a ${email}. Escríbelo aquí para activar tu cuenta. Si no lo ves, revisa la carpeta de spam.`}
					</Text>
					<TextInput
						style={[styles.input, { backgroundColor: colors.inputBg, color: colors.textPrimaryLight }]}
						placeholder="Código del correo"
						placeholderTextColor={colors.textSecondaryLight}
						value={code}
						onChangeText={setCode}
						keyboardType="number-pad"
						maxLength={8}
						autoFocus
					/>
					<PrimaryButton
						title="Confirmar"
						onPress={confirm}
						loading={loading}
						style={{ backgroundColor: accent }}
					/>
					<TouchableOpacity style={styles.link} onPress={() => resend()} disabled={wait > 0}>
						<Text style={[styles.linkText, { color: wait > 0 ? colors.textSecondaryLight : accent }]}>
							{wait > 0 ? `Reenviar código (${wait} s)` : "Reenviar código"}
						</Text>
					</TouchableOpacity>
					<TouchableOpacity style={styles.link} onPress={onBack}>
						<Text style={[styles.linkText, { color: colors.textSecondaryLight }]}>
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
	hint: { marginBottom: Spacing.md, textAlign: "center", fontSize: FontSize.md },
	input: {
		borderRadius: BorderRadius.md,
		height: 48,
		paddingHorizontal: Spacing.md,
		marginBottom: Spacing.sm,
		fontSize: FontSize.lg,
		textAlign: "center",
		letterSpacing: 6,
	},
	link: { marginTop: Spacing.lg, alignItems: "center" },
	linkText: { fontSize: FontSize.sm, fontWeight: FontWeight.semibold },
});
