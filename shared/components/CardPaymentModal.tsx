import React, { useRef, useState } from "react";
import { ActivityIndicator, Modal, Pressable, StyleSheet, View } from "react-native";
import { WebView, type WebViewMessageEvent } from "react-native-webview";
import { SafeAreaProvider, SafeAreaView } from "react-native-safe-area-context";
import { Ionicons } from "@expo/vector-icons";
import { Text } from "@coco/shared/components/Typography";
import { FontSize, FontWeight, Spacing } from "@coco/shared/config/theme";
import { useRoleColor } from "@coco/shared/hooks/useRoleColor";
import { useTheme } from "@coco/shared/hooks/useTheme";

/** Un formulario (Brick) de Mercado Pago. */
export interface CardForm {
	title: string;
	publicKey: string;
	/** payment: paga, con tarjetas guardadas o nueva. cardPayment: solo captura una tarjeta. */
	brick: "payment" | "cardPayment";
	initialization: Record<string, unknown>;
	paymentMethods: Record<string, unknown>;
	submitText?: string;
}

interface Props {
	/** Null = cerrado. */
	form: CardForm | null;
	onClose: () => void;
	/** Recibe lo que entrega el formulario (token de un solo uso). Si lanza, el mensaje se muestra y se reintenta. */
	onSubmit: (data: any) => Promise<void>;
}

/** JSON seguro para incrustar dentro de un <script>. */
const inline = (value: unknown) => JSON.stringify(value).replace(/</g, "\\u003c");

// La tarjeta se captura en campos de Mercado Pago (iframes suyos): la app solo recibe el token.
const page = (form: CardForm, color: string, background: string, dark: boolean) => `<!DOCTYPE html>
<html><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1, maximum-scale=1">
<style>body{margin:0;background:${background}}</style></head>
<body><div id="card"></div>
<script src="https://sdk.mercadopago.com/js/v2"></script>
<script>
const send = (m) => window.ReactNativeWebView.postMessage(JSON.stringify(m));
let retry = null;
window.paymentFailed = () => { if (retry) retry(); retry = null; };
try {
	const mp = new MercadoPago(${inline(form.publicKey)}, { locale: "es-MX" });
	mp.bricks().create(${inline(form.brick)}, "card", {
		initialization: ${inline(form.initialization)},
		customization: {
			paymentMethods: ${inline(form.paymentMethods)},
			visual: {
				hideFormTitle: true,
				texts: ${inline(form.submitText ? { formSubmit: form.submitText } : {})},
				style: { theme: ${inline(dark ? "dark" : "default")}, customVariables: { baseColor: ${inline(color)} } },
			},
		},
		callbacks: {
			onReady: () => send({ type: "ready" }),
			onSubmit: (data) => new Promise((_resolve, reject) => { retry = reject; send({ type: "submit", data: data.formData || data }); }),
			onError: (e) => { if (e && e.type === "critical") send({ type: "broken" }); },
		},
	}).catch(() => send({ type: "broken" }));
} catch (e) {
	send({ type: "broken" });
}
</script></body></html>`;

const Sheet = ({ form, onClose, onSubmit }: Props & { form: CardForm }) => {
	const { colors, isDark } = useTheme();
	const accent = useRoleColor();
	const web = useRef<WebView<object>>(null);
	const busy = useRef(false);
	const [ready, setReady] = useState(false);
	const [paying, setPaying] = useState(false);
	const [error, setError] = useState<string | null>(null);
	// Fijo durante toda la captura: cambiar el HTML recargaria el formulario y borraria lo escrito.
	const [html] = useState(() => page(form, accent, colors.surfaceLight, isDark));

	const onMessage = async (event: WebViewMessageEvent) => {
		const message = JSON.parse(event.nativeEvent.data);
		if (message.type === "ready") setReady(true);
		if (message.type === "broken") {
			setReady(true);
			setError("No se pudo cargar el formulario. Revisa tu conexión y vuelve a intentar.");
		}
		if (message.type !== "submit" || busy.current) return;
		busy.current = true;
		setPaying(true);
		setError(null);
		try {
			await onSubmit(message.data);
		} catch (e: any) {
			setError(e?.message ?? "No se pudo completar. Inténtalo de nuevo.");
			web.current?.injectJavaScript("window.paymentFailed(); true;");
		} finally {
			busy.current = false;
			setPaying(false);
		}
	};

	// Mientras se cobra no se puede cerrar: el resultado se perderia de vista.
	const close = () => {
		if (!busy.current) onClose();
	};

	return (
		<Modal visible animationType="slide" onRequestClose={close}>
			<SafeAreaProvider>
				<SafeAreaView style={[styles.screen, { backgroundColor: colors.surfaceLight }]}>
					<View style={styles.header}>
						<Text style={[styles.title, { color: colors.textPrimaryLight }]}>{form.title}</Text>
						<Pressable
							onPress={close}
							disabled={paying}
							hitSlop={12}
							accessibilityRole="button"
							accessibilityLabel="Cerrar"
						>
							<Ionicons
								name="close"
								size={26}
								color={paying ? colors.textSecondaryLight : colors.textPrimaryLight}
							/>
						</Pressable>
					</View>
					{error && (
						<Text style={[styles.error, { color: colors.error }]} accessibilityLiveRegion="polite">
							{error}
						</Text>
					)}
					<View style={styles.screen}>
						<WebView<object>
							ref={web}
							source={{ html, baseUrl: "https://localhost" }}
							originWhitelist={["https://*", "about:*"]}
							onMessage={onMessage}
							onError={() => setError("No se pudo cargar el formulario. Revisa tu conexión.")}
							style={{ backgroundColor: colors.surfaceLight }}
						/>
						{!ready && <ActivityIndicator style={styles.loading} size="large" color={accent} />}
					</View>
				</SafeAreaView>
			</SafeAreaProvider>
		</Modal>
	);
};

export const CardPaymentModal = (props: Props) => (props.form ? <Sheet {...props} form={props.form} /> : null);

const styles = StyleSheet.create({
	screen: { flex: 1 },
	header: {
		flexDirection: "row",
		alignItems: "center",
		justifyContent: "space-between",
		padding: Spacing.md,
	},
	title: { fontSize: FontSize.lg, fontWeight: FontWeight.bold },
	error: {
		fontSize: FontSize.sm,
		paddingHorizontal: Spacing.md,
		paddingBottom: Spacing.sm,
	},
	loading: { position: "absolute", top: Spacing.md, alignSelf: "center" },
});
