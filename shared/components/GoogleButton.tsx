import React, { useEffect, useState } from "react";
import {
	ActivityIndicator,
	Platform,
	TouchableOpacity,
	StyleSheet,
	View,
} from "react-native";
import { Text } from "@coco/shared/components/Typography";
import Svg, { G, Path } from "react-native-svg";
import Constants from "expo-constants";
import { IS_EXPO_GO } from "@coco/shared/native/expoGo";
import { HAS_NATIVE_GOOGLE, nativeGoogleIdToken } from "@coco/shared/native/googleSignIn";
import * as Linking from "expo-linking";
import * as WebBrowser from "expo-web-browser";
import { useTheme } from "../hooks/useTheme";
import { useDialog } from "../providers/DialogContext";
import { useSupabaseContext } from "../providers/SupabaseContext";

WebBrowser.maybeCompleteAuthSession();

/**
 * URL a la que Supabase devuelve al usuario. Expo Go solo abre exp://<ip>:<puerto>/--/...; el APK usa el
 * scheme propio de la app (coco-client://, etc.).
 */
const authRedirectUrl = () => {
	if (!IS_EXPO_GO) return Linking.createURL("auth-callback");
	const host = Constants.expoConfig?.hostUri ?? Constants.expoGoConfig?.debuggerHost;
	return host ? `exp://${host}/--/auth-callback` : Linking.createURL("auth-callback");
};

/** Junta los parámetros de la URL de regreso: vienen en el query (código PKCE) o en el fragmento (tokens). */
const parseAuthParams = (url: string) => {
	const params: Record<string, string> = {};
	const [beforeHash, hash = ""] = url.split("#");
	const query = beforeHash.split("?")[1] ?? "";
	for (const part of [query, hash].join("&").split("&")) {
		const [k, v] = part.split("=");
		if (k) params[decodeURIComponent(k)] = decodeURIComponent(v ?? "");
	}
	return params;
};

/** Un correo con cuenta de contraseña no se vincula a Google (migración 11900): el servidor corta el acceso. */
const friendlyGoogleError = (message: string) =>
	/identity|database error|server_error|EMAIL_ACCOUNT_EXISTS|already/i.test(message)
		? "Este correo ya tiene una cuenta con contraseña. Inicia sesión con tu correo y contraseña."
		: message;

/** Web: Google regresa a la página y, si falla, el motivo viene en la dirección. Se lee antes de que la navegación la cambie. */
let webReturnError = Platform.OS === "web" ? new URL(window.location.href).searchParams.get("error_description") : null;

export const GoogleButton = () => {
	const { colors } = useTheme();
	const supabase = useSupabaseContext();
	const { showDialog } = useDialog();
	const [loading, setLoading] = useState(false);

	useEffect(() => {
		if (!webReturnError) return;
		showDialog({ title: "No se pudo iniciar con Google", message: friendlyGoogleError(webReturnError), intent: "error" });
		webReturnError = null;
		window.history.replaceState(null, "", window.location.pathname);
	}, [showDialog]);

	// En un build sale el inicio nativo de Google; en Expo Go (o sin configurar) se abre la página de Google.
	// En ambos casos la sesión la sigue useSessionBootstrap.
	const handleGoogleLogin = async () => {
		if (loading) return;
		setLoading(true);
		const redirectTo = authRedirectUrl();
		try {
			// Web: la pestaña entera va a Google y vuelve; la sesión la recoge Supabase al cargar (platformAuthOptions).
			if (Platform.OS === "web") {
				const { error: webError } = await supabase.auth.signInWithOAuth({
					provider: "google",
					options: { redirectTo: `${window.location.origin}${process.env.EXPO_BASE_URL ?? ""}/` },
				});
				if (webError) throw webError;
				return;
			}
			if (HAS_NATIVE_GOOGLE) {
				const token = await nativeGoogleIdToken();
				if (token === null) return;
				if (token !== "web") {
					const { error: tokenError } = await supabase.auth.signInWithIdToken({ provider: "google", token });
					if (tokenError) throw tokenError;
					return;
				}
			}

			const { data, error } = await supabase.auth.signInWithOAuth({
				provider: "google",
				options: { redirectTo, skipBrowserRedirect: true },
			});
			if (error || !data?.url) throw error ?? new Error("No se pudo iniciar con Google.");

			const result = await WebBrowser.openAuthSessionAsync(data.url, redirectTo);
			if (result.type !== "success") {
				// El usuario cerró el navegador, o no pudo volver a la app.
				if (__DEV__) console.log("Google auth:", result.type, "redirect:", redirectTo);
				return;
			}

			const params = parseAuthParams(result.url);
			if (params.error_description || params.error) throw new Error(params.error_description ?? params.error);
			if (params.code) {
				const { error: exchangeError } = await supabase.auth.exchangeCodeForSession(params.code);
				if (exchangeError) throw exchangeError;
			} else if (params.access_token && params.refresh_token) {
				const { error: sessionError } = await supabase.auth.setSession({
					access_token: params.access_token,
					refresh_token: params.refresh_token,
				});
				if (sessionError) throw sessionError;
			} else {
				throw new Error("Google no devolvió una sesión válida.");
			}
		} catch (e: any) {
			console.error(e);
			showDialog({
				title: "No se pudo iniciar con Google",
				message: `${friendlyGoogleError(e?.message ?? "Inténtalo de nuevo.")}${__DEV__ ? `

redirect: ${redirectTo}` : ""}`,
				intent: "error",
			});
		} finally {
			setLoading(false);
		}
	};

	return (
		<TouchableOpacity
			style={[
				styles.googleButton,
				{ backgroundColor: colors.surfaceLight, borderColor: colors.borderLight },
			]}
			onPress={handleGoogleLogin}
			activeOpacity={0.9}
			disabled={loading}
		>
			<View style={styles.googleIconWrapper}>
				{loading ? <ActivityIndicator size="small" color={colors.textSecondaryLight} /> : <GoogleIcon />}
			</View>
			<Text style={[styles.googleButtonText, { color: colors.textPrimaryLight }]}>
				Continuar con Google
			</Text>
		</TouchableOpacity>
	);
};
const GoogleIcon = () => (
	<Svg width="18" height="18" viewBox="0 0 48 48">
		<G>
			<Path
				fill="#EA4335"
				d="M24 9.5c3.54 0 6.71 1.22 9.21 3.6l6.85-6.85C35.9 2.38 30.47 0 24 0 14.62 0 6.51 5.38 2.56 13.22l7.98 6.19C12.43 13.72 17.74 9.5 24 9.5z"
			/>
			<Path
				fill="#4285F4"
				d="M46.98 24.55c0-1.57-.15-3.09-.38-4.55H24v9.02h12.94c-.58 2.96-2.26 5.48-4.78 7.18l7.73 6c4.51-4.18 7.09-10.36 7.09-17.65z"
			/>
			<Path
				fill="#FBBC05"
				d="M10.53 28.59c-.48-1.45-.76-2.99-.76-4.59s.27-3.14.76-4.59l-7.98-6.19C.92 16.46 0 20.12 0 24c0 3.88.92 7.54 2.56 10.78l7.97-6.19z"
			/>
			<Path
				fill="#34A853"
				d="M24 48c6.48 0 11.93-2.13 15.89-5.81l-7.73-6c-2.15 1.45-4.92 2.3-8.16 2.3-6.26 0-11.57-4.22-13.47-9.91l-7.98 6.19C6.51 42.62 14.62 48 24 48z"
			/>
		</G>
	</Svg>
);
const styles = StyleSheet.create({
	googleButton: {
		flexDirection: "row",
		justifyContent: "center",
		borderWidth: 1,
		minHeight: 48,
		borderRadius: 8,
		alignItems: "center",
		marginTop: 10,
	},
	// En iOS imita al botón oficial de Apple (logo junto al texto, todo centrado) para que se vean como pareja.
	googleButtonText: {
		fontSize: 16,
		fontWeight: "600",
	},
	googleIconWrapper: {
		width: 20,
		height: 20,
		marginRight: 6,
		justifyContent: "center",
		alignItems: "center",
	},
});
