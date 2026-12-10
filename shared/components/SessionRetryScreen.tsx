import { useEffect, useRef, useState } from "react";
import { ActivityIndicator, AppState, StyleSheet, TouchableOpacity, View } from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { Text } from "@coco/shared/components/Typography";
import { BorderRadius, FontSize, FontWeight, Spacing } from "@coco/shared/config/theme";
import { useTheme } from "../hooks/useTheme";

/**
 * Pantalla para cuando hay sesión guardada pero no se pudo cargar la cuenta (sin red, tiempo agotado).
 * En vez del formulario de acceso, que confunde porque la sesión sigue ahí, ofrece reintentar.
 * Además reintenta sola (espera creciente hasta 15 s y al volver la app al frente): al regresar la red
 * la cuenta carga sin que el usuario toque nada (L-63). Al cargar, la app deja de mostrar esta pantalla.
 */
const AUTO_RETRY_DELAYS_MS = [3000, 5000, 10000, 15000];

export const SessionRetryScreen = ({ color, onRetry }: { color: string; onRetry: () => Promise<void> | void }) => {
	const { colors } = useTheme();
	const [busy, setBusy] = useState(false);
	const inFlight = useRef(false);
	const onRetryRef = useRef(onRetry);
	onRetryRef.current = onRetry;

	const runRetry = async () => {
		if (inFlight.current) return;
		inFlight.current = true;
		try {
			await onRetryRef.current();
		} catch (e) {
			console.warn("Reintento de sesión fallido:", e);
		} finally {
			inFlight.current = false;
		}
	};

	const retry = async () => {
		setBusy(true);
		try {
			await runRetry();
		} finally {
			setBusy(false);
		}
	};

	useEffect(() => {
		let attempt = 0;
		let timer: ReturnType<typeof setTimeout> | undefined;
		let active = true;
		const schedule = () => {
			const delay = AUTO_RETRY_DELAYS_MS[Math.min(attempt, AUTO_RETRY_DELAYS_MS.length - 1)];
			timer = setTimeout(async () => {
				attempt += 1;
				await runRetry();
				if (active) schedule();
			}, delay);
		};
		schedule();
		const sub = AppState.addEventListener("change", (state) => {
			if (state === "active") {
				attempt = 0;
				void runRetry();
			}
		});
		return () => {
			active = false;
			if (timer) clearTimeout(timer);
			sub.remove();
		};
	}, []);

	return (
		<View style={[styles.screen, { backgroundColor: colors.backgroundLight }]}>
			<Ionicons name="cloud-offline-outline" size={64} color={colors.textSecondaryLight} />
			<Text style={[styles.title, { color: colors.textPrimaryLight }]}>No pudimos cargar tu cuenta</Text>
			<Text style={[styles.text, { color: colors.textSecondaryLight }]}>
				Revisa tu conexión e inténtalo de nuevo. Tu sesión sigue abierta.
			</Text>
			<TouchableOpacity
				style={[styles.button, { backgroundColor: color }]}
				onPress={retry}
				disabled={busy}
				activeOpacity={0.85}
				accessibilityRole="button"
			>
				{busy ? (
					<ActivityIndicator color={colors.textOnPrimary} />
				) : (
					<Text style={[styles.buttonText, { color: colors.textOnPrimary }]}>Reintentar</Text>
				)}
			</TouchableOpacity>
		</View>
	);
};

const styles = StyleSheet.create({
	screen: { flex: 1, alignItems: "center", justifyContent: "center", padding: Spacing.xl, gap: Spacing.md },
	title: { fontSize: FontSize.xl, fontWeight: FontWeight.bold, textAlign: "center", marginTop: Spacing.md },
	text: { fontSize: FontSize.md, textAlign: "center" },
	button: {
		marginTop: Spacing.lg,
		minWidth: 180,
		height: 52,
		borderRadius: BorderRadius.lg,
		alignItems: "center",
		justifyContent: "center",
	},
	buttonText: { fontSize: FontSize.md, fontWeight: FontWeight.bold },
});
