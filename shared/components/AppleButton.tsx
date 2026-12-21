import React, { useRef } from "react";
import { StyleSheet } from "react-native";
import { HAS_APPLE_SIGN_IN, nativeAppleIdToken, takeAppleName } from "@coco/shared/native/appleSignIn";
import { useTheme } from "../hooks/useTheme";
import { useDialog } from "../providers/DialogContext";
import { useSupabaseContext } from "../providers/SupabaseContext";

/** Botón oficial de Apple (solo iOS). La sesión la sigue useSessionBootstrap. */
export const AppleButton = () => {
	const { isDark } = useTheme();
	const supabase = useSupabaseContext();
	const { showDialog } = useDialog();
	const busy = useRef(false);

	if (!HAS_APPLE_SIGN_IN) return null;
	const Apple = require("expo-apple-authentication") as typeof import("expo-apple-authentication");

	const handleAppleLogin = async () => {
		if (busy.current) return;
		busy.current = true;
		try {
			const credential = await nativeAppleIdToken();
			if (!credential) return;
			const { error } = await supabase.auth.signInWithIdToken({ provider: "apple", ...credential });
			if (error) throw error;
		} catch (e: any) {
			takeAppleName();
			console.error(e);
			const message: string = e?.message ?? "Inténtalo de nuevo.";
			showDialog({
				title: "No se pudo iniciar con Apple",
				// Un correo con cuenta de contraseña no se vincula a Apple (migración 11900).
				message: /identity|database error|server_error|EMAIL_ACCOUNT_EXISTS|already/i.test(message)
					? "Este correo ya tiene una cuenta con contraseña. Inicia sesión con tu correo y contraseña."
					: message,
				intent: "error",
			});
		} finally {
			busy.current = false;
		}
	};

	return (
		<Apple.AppleAuthenticationButton
			buttonType={Apple.AppleAuthenticationButtonType.CONTINUE}
			buttonStyle={isDark ? Apple.AppleAuthenticationButtonStyle.WHITE : Apple.AppleAuthenticationButtonStyle.BLACK}
			cornerRadius={8}
			style={styles.button}
			onPress={handleAppleLogin}
		/>
	);
};

const styles = StyleSheet.create({
	button: { height: 48, marginTop: 10 },
});
