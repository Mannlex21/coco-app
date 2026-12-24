import { useState } from "react";
import { StyleSheet, TouchableOpacity, View } from "react-native";
import { StatusBar } from "expo-status-bar";
import { CocoWordmark } from "@coco/shared/components/CocoWordmark";
import { FormScrollView } from "@coco/shared/components/FormScrollView";
import { InputField } from "@coco/shared/components/InputField";
import { PrimaryButton } from "@coco/shared/components/PrimaryButton";
import { SoftKeyboardAvoidingView } from "@coco/shared/components/SoftKeyboardAvoidingView";
import { BottomNotice } from "@coco/shared/components/StickyFooter";
import { Text } from "@coco/shared/components/Typography";
import { FontSize, FontWeight, Spacing } from "@coco/shared/config/theme";
import { useFormErrors } from "@coco/shared/hooks/useFormErrors";
import { useFormKeys } from "@coco/shared/hooks/useFormKeys";
import { useTheme } from "@coco/shared/hooks/useTheme";
import { useDialog } from "@coco/shared/providers/DialogContext";
import { useSupabaseContext } from "@coco/shared/providers/SupabaseContext";
import { PASSWORD_HINT, passwordProblem, passwordStrength } from "@coco/shared/utils/password";

type Field = "name" | "phone" | "email" | "password";

interface Props {
	/** Rol con el que nace la cuenta; admin no lleva (pide acceso al entrar). */
	role?: "client" | "driver" | "business";
	/** Color de la app. */
	color: string;
	onBack: () => void;
	onConfirmEmail: (email: string, password: string) => void;
}

/** Alta con correo de las cuatro apps. */
export const RegisterScreen = ({ role, color, onBack, onConfirmEmail }: Props) => {
	const [form, setForm] = useState<Record<Field, string>>({ name: "", phone: "", email: "", password: "" });
	const [errors, setErrors] = useState<Partial<Record<Field, string>>>({});
	const [loading, setLoading] = useState(false);
	const supabase = useSupabaseContext();
	const { isDark, colors } = useTheme();
	const { showDialog } = useDialog();
	const validation = useFormErrors();
	const keys = useFormKeys();

	const change = (field: Field) => (value: string) => {
		setForm((f) => ({ ...f, [field]: value }));
		if (errors[field]) setErrors((e) => ({ ...e, [field]: undefined }));
	};

	const handleRegister = async () => {
		const email = form.email.trim();
		const name = form.name.replace(/\s+/g, " ").trim();
		const phone = form.phone.replace(/\D/g, "");
		const found: Partial<Record<Field, string>> = {};
		if (!name) found.name = "Escribe tu nombre.";
		if (phone.length !== 10) found.phone = "Escribe tu celular a 10 dígitos.";
		if (email === "") found.email = "Escribe tu correo electrónico.";
		else if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) found.email = "Revisa el formato del correo (ej. nombre@correo.com).";
		if (form.password === "") found.password = "Escribe una contraseña.";
		else if (passwordProblem(form.password)) found.password = passwordProblem(form.password)!;
		setErrors(found);
		if (!validation.report(found)) return;

		setLoading(true);
		try {
			const { data, error } = await supabase.auth.signUp({
				email,
				password: form.password,
				options: {
					// La base copia nombre y celular a `users` (handle_new_user).
					data: { ...(role && { role }), name, phone },
					emailRedirectTo: "https://coco.mannlex21.dev/correo-confirmado",
				},
			});
			if (error) throw error;
			// Con un correo ya registrado Supabase no avisa: devuelve un usuario sin identidades.
			if (data.user && (data.user.identities?.length ?? 0) === 0) throw new Error("User already registered");
			// Con «Confirm email» activo no hay sesión hasta confirmar: se espera a que abra el enlace del correo.
			if (!data.session) return onConfirmEmail(email, form.password);
			showDialog({ title: "¡Éxito!", message: "Cuenta creada", intent: "success" });
		} catch (error: any) {
			console.error(error);
			if (error.message === "User already registered") {
				showDialog({
					title: "Correo ya registrado",
					message: "Este correo ya tiene una cuenta. Inicia sesión con tu contraseña o, si te registraste con Google o Apple, con su botón.",
					type: "options",
					intent: "info",
					confirmText: "Iniciar sesión",
					cancelText: "Cerrar",
					onConfirm: onBack,
				});
				return;
			}
			validation.notice.show(
				"error",
				error.message === "Unable to validate email address: invalid format"
					? "El formato del correo es inválido."
					: error.status === 429
						? "Demasiados intentos. Por favor intenta más tarde."
						: "Ocurrió un problema al registrarte.",
			);
		} finally {
			setLoading(false);
		}
	};

	const strength = passwordStrength(form.password);
	const level = [
		{ label: "Débil", tone: colors.error },
		{ label: "Media", tone: colors.warning },
		{ label: "Fuerte", tone: colors.success },
	][strength - 1];

	return (
		<SoftKeyboardAvoidingView style={{ flex: 1, backgroundColor: colors.backgroundLight }}>
			<FormScrollView contentContainerStyle={styles.container} keyboardShouldPersistTaps="handled" showsVerticalScrollIndicator={false}>
				<StatusBar style={isDark ? "light" : "dark"} animated />
				<CocoWordmark width={200} color={color} />
				<Text style={[styles.title, { color: colors.textPrimaryLight }]}>Crear cuenta</Text>

				<View style={styles.form}>
					<InputField
						placeholder="Nombre completo"
						value={form.name}
						onChangeText={change("name")}
						maxLength={100}
						autoCapitalize="words"
						textContentType="name"
						{...keys.next(0)}
						flush
						error={errors.name}
					/>
					<InputField
						placeholder="Celular (10 dígitos)"
						value={form.phone}
						onChangeText={change("phone")}
						keyboardType="phone-pad"
						textContentType="telephoneNumber"
						maxLength={14}
						{...keys.next(1)}
						flush
						error={errors.phone}
					/>
					<InputField
						placeholder="Correo electrónico"
						value={form.email}
						onChangeText={change("email")}
						autoCapitalize="none"
						keyboardType="email-address"
						maxLength={254}
						{...keys.next(2)}
						flush
						error={errors.email}
					/>
					<InputField
						placeholder="Contraseña"
						value={form.password}
						onChangeText={change("password")}
						maxLength={72}
						{...keys.last(3, handleRegister, loading)}
						flush
						secureTextEntry
						error={errors.password}
					/>

					<View style={styles.strength} accessibilityLiveRegion="polite">
						<View style={styles.bars}>
							{[1, 2, 3].map((n) => (
								<View key={n} style={[styles.bar, { backgroundColor: level && n <= strength ? level.tone : colors.inputBg }]} />
							))}
						</View>
						{level && <Text style={[styles.level, { color: level.tone }]}>{level.label}</Text>}
					</View>
					<Text style={[styles.hint, { color: colors.textSecondaryLight }]}>Usa {PASSWORD_HINT}.</Text>

					<BottomNotice notice={validation.notice} />
					<PrimaryButton title="Crear cuenta" onPress={handleRegister} loading={loading} />

					<TouchableOpacity style={styles.back} onPress={onBack}>
						<Text style={[styles.backText, { color }]}>Regresar a iniciar sesión</Text>
					</TouchableOpacity>
				</View>
			</FormScrollView>
		</SoftKeyboardAvoidingView>
	);
};

const styles = StyleSheet.create({
	container: { flexGrow: 1, alignItems: "center", justifyContent: "center", padding: Spacing.lg },
	title: { fontSize: FontSize.xl, fontWeight: FontWeight.bold, marginTop: Spacing.md, marginBottom: Spacing.lg },
	form: { width: "100%", maxWidth: 420 },
	strength: { flexDirection: "row", alignItems: "center", gap: Spacing.sm, minHeight: 18 },
	bars: { flex: 1, flexDirection: "row", gap: Spacing.xs },
	bar: { flex: 1, height: 6, borderRadius: 3 },
	level: { fontSize: FontSize.sm, fontWeight: FontWeight.semibold },
	hint: { fontSize: FontSize.sm, marginTop: Spacing.xs, marginBottom: Spacing.lg },
	back: { marginTop: Spacing.xl, alignItems: "center" },
	backText: { fontSize: FontSize.sm, fontWeight: FontWeight.semibold },
});
