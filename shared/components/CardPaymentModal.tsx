import React, { useRef, useState } from "react";
import { ActivityIndicator, Pressable, StyleSheet, useWindowDimensions, View } from "react-native";
import { WebView, type WebViewMessageEvent } from "react-native-webview";
import { Ionicons } from "@expo/vector-icons";
import { AnimatedModal } from "@coco/shared/components/AnimatedModal";
import { Text } from "@coco/shared/components/Typography";
import { BorderRadius, FontSize, FontWeight, Spacing } from "@coco/shared/config/theme";
import { useRoleColor } from "@coco/shared/hooks/useRoleColor";
import { useTheme } from "@coco/shared/hooks/useTheme";

/** El formulario de tarjeta, con campos seguros de Mercado Pago. */
export interface CardForm {
	title: string;
	publicKey: string;
	/** Lo que se va a cobrar. Sin monto solo se captura la tarjeta para guardarla. */
	amount?: number;
	/** Correo del pagador al cobrar una tarjeta que no está guardada. */
	email?: string;
	/** Tarjeta guardada: sus datos se muestran fijos y solo se pide el código de seguridad. */
	savedCard?: { id: string; method: string; number: string; expiry: string; holder: string | null };
}

interface Props {
	/** Null = cerrado. */
	form: CardForm | null;
	onClose: () => void;
	/** Recibe lo que entrega el formulario (token de un solo uso). Si lanza, el mensaje se muestra y se reintenta. */
	onSubmit: (data: any) => Promise<void>;
}

// La hoja toma el alto del formulario, que el propio documento avisa cada vez que cambia.
const REPORT_HEIGHT = `new ResizeObserver(() => send({ type: "height", value: document.body.offsetHeight })).observe(document.body);`;

/** JSON seguro para incrustar dentro de un <script>. */
const inline = (value: unknown) => JSON.stringify(value).replace(/</g, "\\u003c");

// Un solo formulario para tarjeta nueva y guardada, para que se vean iguales. El número, el vencimiento y el
// código se escriben en campos de Mercado Pago (iframes suyos): la app solo recibe el token de un solo uso.
const page = (form: CardForm, color: string, background: string, dark: boolean) => {
	const text = dark ? "#ffffff" : "#1a1a1a";
	const border = dark ? "#4a4a4a" : "#bfbfbf";
	const locked = dark ? "#2a2a2a" : "#f5f5f5";
	return `<!DOCTYPE html>
<html><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1, maximum-scale=1">
<style>
body{margin:0;padding:16px;background:${background};color:${text};font-family:Roboto,sans-serif}
label{display:block;font-size:14px;margin-bottom:4px}
.field{box-sizing:border-box;width:100%;height:40px;border:1px solid ${border};border-radius:6px;padding:0 14px;margin-bottom:20px}
input.field{background:transparent;color:${text};font-family:inherit;font-size:16px}
.saved{display:flex;align-items:center;font-size:16px;background:${locked}}
input.saved{background:${locked}}
.row{display:flex;gap:16px}
.row>div{flex:1;min-width:0}
button{display:flex;align-items:center;justify-content:center;gap:12px;width:100%;height:48px;margin-top:32px;border:0;border-radius:6px;background:${color};color:#fff;font-family:inherit;font-size:16px;font-weight:600}
button:disabled{opacity:.5}
#hint{font-size:12px;margin:8px 0 0}
</style></head>
<body><label for="holder">Nombre del titular como aparece en la tarjeta</label>
<input id="holder" class="field" autocomplete="cc-name" maxlength="60" placeholder="María Clara López Roldán">
<label>Número de tarjeta</label><div id="number" class="field"></div>
<div class="row"><div><label>Vencimiento</label><div id="expiry" class="field"></div></div>
<div><label>Código de seguridad</label><div id="cvv" class="field"></div></div></div>
<button id="pay" disabled><svg width="16" height="18" viewBox="0 0 16 18" fill="none" stroke="#fff" stroke-width="1.5"><rect x="1" y="7" width="14" height="10" rx="2"/><path d="M4 7V5a4 4 0 0 1 8 0v2"/><circle cx="8" cy="12" r="1"/></svg>${form.amount ? "Pagar" : "Guardar tarjeta"}</button><p id="hint"></p>
<script src="https://sdk.mercadopago.com/js/v2"></script>
<script>
const send = (m) => window.ReactNativeWebView.postMessage(JSON.stringify(m));
const $ = (id) => document.getElementById(id);
const button = $("pay");
const hint = $("hint");
new ResizeObserver(() => send({ type: "height", value: document.body.offsetHeight })).observe(document.body);
window.paymentFailed = () => { button.disabled = false; };
try {
	const card = ${inline(form.savedCard ?? null)};
	const amount = ${inline(form.amount ?? null)};
	const mp = new MercadoPago(${inline(form.publicKey)}, { locale: "es-MX" });
	const style = { color: ${inline(text)}, fontSize: "16px" };
	let pending = 0;
	const mount = (type, id, placeholder) => {
		pending++;
		const field = mp.fields.create(type, { placeholder, style });
		field.mount(id);
		field.on("ready", () => { if (--pending === 0) { button.disabled = false; send({ type: "ready" }); } });
		return field;
	};
	const cvv = mount("securityCode", "cvv", "Ej.: 123");
	let method = null;
	if (card) {
		$("holder").value = card.holder || "—";
		$("holder").readOnly = true;
		$("holder").className = "field saved";
		for (const id of ["number", "expiry"]) {
			$(id).textContent = card[id];
			$(id).className = "field saved";
		}
	} else {
		const number = mount("cardNumber", "number", "1234 1234 1234 1234");
		mount("expirationDate", "expiry", "MM/AA");
		// Con los primeros dígitos se sabe qué tarjeta es; hay marcas con otro largo de número y de código.
		number.on("binChange", async ({ bin }) => {
			method = null;
			if (!bin) return;
			const found = await mp.getPaymentMethods({ bin }).catch(() => null);
			method = found?.results?.find((m) => ["credit_card", "debit_card", "prepaid_card"].includes(m.payment_type_id)) ?? null;
			const settings = method?.settings?.[0];
			if (settings) {
				number.update({ settings: settings.card_number });
				cvv.update({ settings: settings.security_code });
			}
		});
	}
	button.onclick = async () => {
		const holder = $("holder").value.trim();
		if (!card && !holder) { hint.textContent = "Escribe el nombre del titular."; return; }
		button.disabled = true;
		hint.textContent = "";
		try {
			const token = await mp.fields.createCardToken(card ? { cardId: card.id } : { cardholderName: holder });
			if (!card && amount && !method) {
				hint.textContent = "No se reconoce la tarjeta. Revisa el número.";
				button.disabled = false;
				return;
			}
			const data = { token: token.id };
			if (amount) Object.assign(data, {
				transaction_amount: amount,
				payment_method_id: card ? card.method : method.id,
				issuer_id: card ? undefined : method.issuer?.id,
				payer: card ? { type: "customer" } : { email: ${inline(form.email ?? null)} },
			});
			send({ type: "submit", data });
		} catch (e) {
			hint.textContent = card ? "Revisa el código de seguridad." : "Revisa los datos de la tarjeta.";
			button.disabled = false;
		}
	};
} catch (e) {
	send({ type: "broken" });
}
</script></body></html>`;
};

interface FormProps {
	form: CardForm;
	onSubmit: Props["onSubmit"];
	onClose: () => void;
	/** Con él se muestra la flecha para regresar al paso anterior. */
	onBack?: () => void;
}

/** Encabezado y formulario de tarjeta; va dentro de una hoja inferior. */
export const CardPaymentForm = ({ form, onSubmit, onClose, onBack }: FormProps) => {
	const { colors, isDark } = useTheme();
	const accent = useRoleColor();
	const { height: screen } = useWindowDimensions();
	const web = useRef<WebView<object>>(null);
	const busy = useRef(false);
	const [height, setHeight] = useState(380);
	const [ready, setReady] = useState(false);
	const [paying, setPaying] = useState(false);
	const [error, setError] = useState<string | null>(null);
	// Fijo durante toda la captura: cambiar el HTML recargaria el formulario y borraria lo escrito.
	const [html] = useState(() => page(form, accent, colors.surfaceLight, isDark));

	const onMessage = async (event: WebViewMessageEvent) => {
		const message = JSON.parse(event.nativeEvent.data);
		if (message.type === "height" && message.value > 0) setHeight(message.value);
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

	const icon = paying ? colors.textSecondaryLight : colors.textPrimaryLight;

	return (
		<View style={[styles.sheet, { backgroundColor: colors.surfaceLight }]}>
			<View style={styles.header}>
				{onBack && (
					<Pressable
						onPress={onBack}
						disabled={paying}
						hitSlop={12}
						accessibilityRole="button"
						accessibilityLabel="Regresar"
					>
						<Ionicons name="arrow-back" size={24} color={icon} />
					</Pressable>
				)}
				<Text style={[styles.title, { color: colors.textPrimaryLight }]}>{form.title}</Text>
				<Pressable
					onPress={onClose}
					disabled={paying}
					hitSlop={12}
					accessibilityRole="button"
					accessibilityLabel="Cerrar"
				>
					<Ionicons name="close" size={26} color={icon} />
				</Pressable>
			</View>
			{error && (
				<Text style={[styles.error, { color: colors.error }]} accessibilityLiveRegion="polite">
					{error}
				</Text>
			)}
			<View style={[styles.body, { height: Math.min(height, screen * 0.75) }]}>
				<WebView<object>
					ref={web}
					source={{ html, baseUrl: "https://localhost" }}
					originWhitelist={["https://*", "about:*"]}
					onMessage={onMessage}
					onError={() => setError("No se pudo cargar el formulario. Revisa tu conexión.")}
					nestedScrollEnabled
					style={{ backgroundColor: colors.surfaceLight }}
				/>
				{!ready && <ActivityIndicator style={styles.loading} size="large" color={accent} />}
			</View>
		</View>
	);
};

/** La hoja con un formulario suelto (p. ej. agregar tarjeta). */
export const CardPaymentModal = ({ form, onClose, onSubmit }: Props) => {
	const busy = useRef(false);
	// Mientras se envia no se puede cerrar: el resultado se perderia de vista.
	const close = () => {
		if (!busy.current) onClose();
	};
	return (
		<AnimatedModal visible={!!form} onRequestClose={close} variant="sheet" dismissOnBackdrop={false}>
			{form && (
				<CardPaymentForm
					form={form}
					onClose={close}
					onSubmit={async (data) => {
						busy.current = true;
						try {
							await onSubmit(data);
						} finally {
							busy.current = false;
						}
					}}
				/>
			)}
		</AnimatedModal>
	);
};

const styles = StyleSheet.create({
	sheet: { flexShrink: 1, borderTopLeftRadius: BorderRadius.xl, borderTopRightRadius: BorderRadius.xl },
	header: { flexDirection: "row", alignItems: "center", gap: Spacing.sm, padding: Spacing.lg },
	title: { flex: 1, fontSize: FontSize.lg, fontWeight: FontWeight.bold },
	error: { fontSize: FontSize.sm, paddingHorizontal: Spacing.lg, paddingBottom: Spacing.sm },
	body: { flexShrink: 1 },
	loading: { position: "absolute", top: Spacing.md, alignSelf: "center" },
});
