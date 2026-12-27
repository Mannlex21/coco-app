import { useEffect, useRef, useState } from "react";
import {
	StyleSheet,
	View,
	ActivityIndicator,
	AppState,
	TouchableOpacity,
	KeyboardAvoidingView,
	Platform,
	ScrollView,
} from "react-native";
import { Text } from "@coco/shared/components/Typography";
import { CocoWordmark } from "@coco/shared/components";
import {
	FontSize,
	FontWeight,
	Spacing,
} from "@coco/shared/config/theme";
import { useTheme } from "@coco/shared/hooks";
import { useDialog, useSupabaseContext } from "@coco/shared/providers";
import { StatusBar } from "expo-status-bar";

interface Props {
	/** El logo ya está al lado (panel de marca en pantalla ancha). */
	hideBrand?: boolean;
	role: "business" | "driver" | "client" | "admin";
	email: string;
	/** Contraseña con la que se registró: se usa para entrar solo en cuanto el correo queda confirmado. */
	password: string;
	/** Pide un correo nuevo al abrir (cuando el usuario llega desde el acceso, sin acabar de registrarse). */
	resendOnMount?: boolean;
	onBack: () => void;
}

const RESEND_SECONDS = 60;
const POLL_MS = 5000;

/**
 * Espera a que el usuario abra el enlace del correo de confirmación. El enlace confirma la cuenta en el
 * navegador; aquí se intenta iniciar sesión (al volver a la app y cada pocos segundos) y, en cuanto el
 * correo está confirmado, el listener de sesión entra a la app solo.
 */
export const ConfirmEmailScreen: React.FC<Props> = ({ role, email, password, resendOnMount, onBack, hideBrand }) => {
	const supabase = useSupabaseContext();
	const { colors, isDark } = useTheme();
	const { showDialog } = useDialog();
	const accent =
		role === "driver"
			? colors.driverBg
			: role === "client"
				? colors.clientBg
				: role === "admin"
					? colors.adminBg
					: colors.businessBg;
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
		const { error } = await supabase.auth.resend({
			type: "signup",
			email,
			options: { emailRedirectTo: "https://coco.mannlex21.dev/correo-confirmado" },
		});
		if (error) {
			setWait(0);
			return fail(
				(error as any).status === 429
					? "Espera un momento antes de pedir otro correo."
					: "No pudimos enviar el correo. Inténtalo de nuevo.",
			);
		}
		if (!silent) showDialog({ title: "Correo enviado", message: `Revisa ${email}.`, intent: "success" });
	};

	useEffect(() => {
		if (resendOnMount) resend(true);
		// eslint-disable-next-line react-hooks/exhaustive-deps
	}, []);

	// Mientras el correo siga sin confirmar, signIn falla con «Email not confirmed» y se sigue esperando.
	const trying = useRef(false);
	const tryEnter = async () => {
		if (trying.current) return;
		trying.current = true;
		try {
			await supabase.auth.signInWithPassword({ email, password });
		} finally {
			trying.current = false;
		}
	};

	useEffect(() => {
		const timer = setInterval(tryEnter, POLL_MS);
		const sub = AppState.addEventListener("change", (state) => {
			if (state === "active") tryEnter();
		});
		return () => {
			clearInterval(timer);
			sub.remove();
		};
		// eslint-disable-next-line react-hooks/exhaustive-deps
	}, []);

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
				<Text style={[styles.title, { color: colors.textPrimaryLight }]}>Confirma tu correo</Text>
				<View style={styles.inputContainer}>
					<Text style={[styles.hint, { color: colors.textSecondaryLight }]}>
						{`Te enviamos un correo a ${email}. Abre el enlace para activar tu cuenta y vuelve aquí: entrarás automáticamente. Si no lo ves, revisa la carpeta de spam.`}
					</Text>
					<ActivityIndicator color={accent} style={styles.spinner} />
					<TouchableOpacity style={styles.link} onPress={() => resend()} disabled={wait > 0}>
						<Text style={[styles.linkText, { color: wait > 0 ? colors.textSecondaryLight : accent }]}>
							{wait > 0 ? `Reenviar correo (${wait} s)` : "Reenviar correo"}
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
	spinner: { marginTop: Spacing.sm },
	link: { marginTop: Spacing.lg, alignItems: "center" },
	linkText: { fontSize: FontSize.sm, fontWeight: FontWeight.semibold },
});
