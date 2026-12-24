import { useEffect, useState } from "react";
import { Platform } from "react-native";
import * as LocalAuthentication from "expo-local-authentication";
import * as SecureStore from "@coco/shared/native/secureStore";
import type { SupabaseClient } from "@supabase/supabase-js";
import { create } from "zustand";
import { useAppStore } from "@coco/shared/hooks/useAppStore";

/**
 * Entrar con huella, como en una app de banco:
 * - Se guarda el id de la cuenta que activó la huella (interruptor del perfil). En la app de administración además tapa la
 *   app al abrirla y al volver de segundo plano (BiometricGate); en las demás solo sirve para entrar.
 * - Al cerrar sesión con la huella activada se conserva la cuenta recordada (correo, nombre y el token de renovación,
 *   sin la contraseña, en el almacén seguro): el acceso muestra "Entrar como …" y basta la huella, sin contraseña.
 *   La sesión se quita solo del teléfono, sin avisar al servidor: `auth.signOut` (incluso con `scope: "local"`) revoca la
 *   sesión en el servidor y el token guardado dejaría de servir.
 */
/** Tiempo en segundo plano (ms) a partir del cual la app de administración vuelve a pedir la huella. */
export const LOCK_AFTER_MS = 60_000;

const STORAGE_KEY = "coco-biometric-user";
const REMEMBER_KEY = "coco-biometric-remembered";

export interface RememberedAccount {
	userId: string;
	email: string;
	name: string;
}

interface BiometricState {
	/** Terminó de leerse lo guardado en el teléfono. */
	ready: boolean;
	/** Cuenta que activó el desbloqueo con huella, o null. */
	enabledFor: string | null;
	locked: boolean;
	/** Cuenta cuya sesión se cerró con la huella activada; null si no hay o no se puede usar. */
	remembered: RememberedAccount | null;
	lock: () => void;
	unlock: () => void;
	enable: (userId: string) => Promise<void>;
	disable: () => Promise<void>;
}

export const useBiometricStore = create<BiometricState>((set) => ({
	ready: false,
	enabledFor: null,
	locked: false,
	remembered: null,
	enable: async (userId) => {
		await SecureStore.setItemAsync(STORAGE_KEY, userId);
		set({ enabledFor: userId, locked: false });
	},
	lock: () => set((s) => (s.enabledFor ? { locked: true } : s)),
	unlock: () => set({ locked: false }),
	disable: async () => {
		await SecureStore.deleteItemAsync(STORAGE_KEY);
		await SecureStore.deleteItemAsync(REMEMBER_KEY);
		set({ enabledFor: null, locked: false, remembered: null });
	},
}));

// Al abrir la app, si hay una cuenta con huella activada, arranca bloqueada; y si quedó una cuenta recordada, se carga para el acceso.
Promise.all([SecureStore.getItemAsync(STORAGE_KEY), SecureStore.getItemAsync(REMEMBER_KEY)])
	.then(([id, raw]) => {
		let remembered: RememberedAccount | null = null;
		try {
			if (raw) {
				const { userId, email, name } = JSON.parse(raw);
				remembered = { userId, email, name };
			}
		} catch {
			// Dato dañado: se ignora.
		}
		useBiometricStore.setState({ ready: true, enabledFor: id, locked: !!id, remembered });
	})
	.catch(() => useBiometricStore.setState({ ready: true }));

/** El teléfono tiene lector o reconocimiento facial y al menos una huella/rostro registrado. */
export const canUseBiometrics = async (): Promise<boolean> => {
	try {
		return (await LocalAuthentication.hasHardwareAsync()) && (await LocalAuthentication.isEnrolledAsync());
	} catch {
		return false;
	}
};

/** Pide la huella (o el bloqueo de pantalla del teléfono si falla). `true` si se autenticó. */
export const authenticateBiometric = async (promptMessage: string): Promise<boolean> => {
	try {
		const result = await LocalAuthentication.authenticateAsync({
			promptMessage,
			cancelLabel: "Cancelar",
		});
		return result.success;
	} catch {
		return false;
	}
};

/** Qué usa el teléfono para desbloquear: Face ID (solo iPhone con reconocimiento facial) o huella (Android y Touch ID). */
export type BiometricKind = "face" | "fingerprint";

/** En Android siempre «huella»; en iOS, Face ID si el aparato tiene reconocimiento facial y huella (Touch ID) si no. */
export const useBiometricKind = (): BiometricKind => {
	const [kind, setKind] = useState<BiometricKind>("fingerprint");
	useEffect(() => {
		if (Platform.OS !== "ios") return;
		let alive = true;
		LocalAuthentication.supportedAuthenticationTypesAsync()
			.then((types) => alive && setKind(types.includes(LocalAuthentication.AuthenticationType.FACIAL_RECOGNITION) ? "face" : "fingerprint"))
			.catch(() => {});
		return () => {
			alive = false;
		};
	}, []);
	return kind;
};

/** Nombre para los textos: «Face ID» o «huella». */
export const biometricName = (kind: BiometricKind) => (kind === "face" ? "Face ID" : "huella");

/** `null` mientras se consulta; `false` si el teléfono no puede usar huella (la opción no se muestra). */
export const useBiometricAvailable = (): boolean | null => {
	const [available, setAvailable] = useState<boolean | null>(null);
	useEffect(() => {
		let alive = true;
		canUseBiometrics().then((v) => alive && setAvailable(v));
		return () => {
			alive = false;
		};
	}, []);
	return available;
};

/**
 * Cierra la sesión. Con la huella activada para esta cuenta, guarda el token de renovación y cierra solo en el teléfono
 * para que el siguiente acceso sea únicamente con la huella; sin ella, cierra la sesión en todos lados como siempre.
 */
export const signOutKeepingBiometric = async (supabase: SupabaseClient) => {
	const { user, appRole } = useAppStore.getState();
	// Sin sesión en el teléfono no puede atender ofertas: el repartidor queda fuera de línea (aún con sesión, por RLS).
	if (user && appRole === "driver") {
		const { error } = await supabase.from("driver_availability").update({ is_online: false }).eq("driver_id", user.id);
		if (error) console.error("No se pudo poner fuera de línea:", error);
	}
	const { enabledFor } = useBiometricStore.getState();
	if (user && enabledFor === user.id) {
		const { data } = await supabase.auth.getSession();
		const refreshToken = data.session?.refresh_token;
		// `_removeSession` borra la sesión guardada y emite SIGNED_OUT sin tocar el servidor (no hay API pública para eso).
		const removeLocalSession = (supabase.auth as unknown as { _removeSession?: () => Promise<void> })._removeSession;
		if (refreshToken && removeLocalSession) {
			await SecureStore.setItemAsync(
				REMEMBER_KEY,
				JSON.stringify({ userId: user.id, email: user.email, name: user.name, refreshToken }),
			);
			useBiometricStore.setState({ remembered: { userId: user.id, email: user.email ?? "", name: user.name }, locked: false });
			await removeLocalSession.call(supabase.auth);
			return { error: null };
		}
	}
	// Solo este equipo: sin `local` se cerraba la cuenta en todos (p. ej. la tableta del negocio).
	return supabase.auth.signOut({ scope: "local" });
};

/** Acceso con huella a la cuenta recordada. Devuelve un mensaje de error, o null si entró (o si el usuario canceló). */
export const signInWithRemembered = async (supabase: SupabaseClient): Promise<string | null> => {
	const raw = await SecureStore.getItemAsync(REMEMBER_KEY);
	if (!raw) return "No hay una cuenta guardada. Inicia sesión con tu contraseña.";
	if (!(await authenticateBiometric("Entra a tu cuenta"))) return null;
	const { userId, refreshToken } = JSON.parse(raw);
	const { error } = await supabase.auth.refreshSession({ refresh_token: refreshToken });
	if (error) {
		// Token revocado o vencido: se olvida la cuenta y se pide la contraseña.
		await useBiometricStore.getState().disable();
		return "Tu sesión caducó. Inicia sesión con tu contraseña.";
	}
	// El token guardado ya se usó: se borra y vuelve a guardarse al cerrar sesión.
	await SecureStore.deleteItemAsync(REMEMBER_KEY);
	useBiometricStore.setState({ remembered: null });
	await useBiometricStore.getState().enable(userId);
	return null;
};
