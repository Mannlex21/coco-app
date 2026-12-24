import { Fragment, useState, type ReactNode } from "react";
import { StyleSheet, TouchableOpacity, View } from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { Text } from "@coco/shared/components/Typography";
import { ActionBar } from "@coco/shared/components/ActionBar";
import { ChoiceSheet } from "@coco/shared/components/ChoiceSheet";
import { InputField } from "@coco/shared/components/InputField";
import { BorderRadius, FontSize, FontWeight, Spacing } from "@coco/shared/config/theme";
import { useFormKeys } from "@coco/shared/hooks/useFormKeys";
import { usePlatformSettings } from "@coco/shared/hooks/supabase/usePlatformSettings";
import { useTheme } from "@coco/shared/hooks/useTheme";
import { useDialog } from "@coco/shared/providers/DialogContext";
import { cashProblemChoices } from "@coco/shared/utils/cashReport";
import { useDriverActions, type ProblemKind } from "@/hooks/useDriverActions";
import type { DriverOrder } from "@/hooks/useDriverStore";
import { locationProblem } from "@/services/locationTask";
import type { MapTarget } from "@/utils/geo";
import { PROBLEM_KINDS, RELEASE_LABELS, RELEASE_REASONS } from "@/utils/reasons";
import type { RouteStop } from "@/utils/route";
import { amountToCollect, canPrepay, cashToBusiness, formatMoney, owesCash, shortOrderId } from "@/utils/orderUi";

export const STOP_LABEL: Record<RouteStop["type"], string> = {
	pickup: "Recoger en",
	delivery: "Entregar a",
	return: "Regresar el efectivo a",
};

interface Props {
	order: DriverOrder;
	/** Su parada que sigue, con el número que tiene en el mapa. */
	stop?: RouteStop & { number: number };
	totalStops: number;
	/** El color que distingue a este pedido en el mapa y en la lista. */
	color: string;
	onRoute: (target: MapTarget) => void;
	onDetail: () => void;
	/** Con varios pedidos, los botones dicen de cuál son. */
	named?: boolean;
	/** Para fijar los botones aparte; sin él van debajo de los datos. */
	children?: (body: ReactNode, bar: ReactNode) => ReactNode;
}

/** Lo que toca ahora en un pedido: a dónde ir, cuánto cobrar, el PIN y el botón del siguiente paso. */
export const RouteOrderCard = ({ order, stop, totalStops, color, onRoute, onDetail, named, children }: Props) => {
	const { colors } = useTheme();
	const { showDialog } = useDialog();
	const keys = useFormKeys();
	const mapOn = usePlatformSettings("map_")?.map_enabled === 1;
	const { startDelivery, confirmDelivery, handCash, releaseOrder, reportProblem, reportCashProblem } = useDriverActions();
	const [busy, setBusy] = useState(false);
	const [pin, setPin] = useState("");
	const [pinMissing, setPinMissing] = useState(false);
	const [sheet, setSheet] = useState<"release" | "problem" | "cash" | null>(null);

	// En el panel este componente no se remonta al pasar al siguiente pedido: lo escrito para el anterior no le sirve.
	const [shown, setShown] = useState(order.id);
	if (shown !== order.id) {
		setShown(order.id);
		setPin("");
		setPinMissing(false);
		setSheet(null);
		setBusy(false);
	}

	const pinNeeded = order.pinRequired && !order.pinReleasedAt;
	const toCollect = amountToCollect(order);
	const cashDue = owesCash(order);
	const handOver = cashDue && !order.cashHandedAt && !order.cashReportOpenAt;
	const inFlight = order.status === "assigned" || order.status === "in_transit";

	const run = async (action: () => Promise<void>) => {
		setBusy(true);
		try {
			await action();
		} catch (err: any) {
			showDialog({ title: "No se pudo completar", message: err?.message ?? "Inténtalo de nuevo.", intent: "error" });
		} finally {
			setBusy(false);
		}
	};
	const confirm = (title: string, message: string, action: () => Promise<void>, intent: "primary" | "warning" | "error" = "primary") =>
		showDialog({ title, message, type: "options", intent, onConfirm: () => void run(action) });

	// Sin ubicación el repartidor no tiene cómo probar que llegó: se le pide encenderla antes de salir.
	const leave = async () => {
		const problem = mapOn ? await locationProblem(true).catch(() => null) : null;
		confirm(
			"Salir a entregar",
			problem
				? "Tu ubicación está apagada. Si el negocio libera el PIN y no hay registro de que llegaste, la responsabilidad de la entrega será tuya."
				: "El negocio y el cliente verán que el pedido va en camino.",
			() => startDelivery(order.id),
			problem ? "error" : "primary",
		);
	};

	const deliver = () => {
		if (pinNeeded && pin.length < 4) return setPinMissing(true);
		confirm(
			"Confirmar entrega",
			order.paymentMethod === "card" && toCollect === 0
				? "¿Entregaste el pedido? Ya está pagado con tarjeta."
				: `¿Entregaste el pedido y cobraste ${formatMoney(toCollect)} en efectivo?`,
			async () => {
				const ok = await confirmDelivery(order.id, pinNeeded ? pin : undefined);
				if (!ok) throw new Error("El PIN no es correcto. Pídeselo de nuevo al cliente o llama al negocio para que lo libere.");
			},
		);
	};

	const give = () =>
		confirm(
			"Entregar el efectivo",
			`¿Le entregaste ${formatMoney(cashToBusiness(order))} en efectivo a ${order.businessName}? El negocio deberá confirmarlo.`,
			() => handCash([order.id]),
		);

	const prepay = () =>
		confirm(
			"Yo lo pago y cobro al entregar",
			`Paga ${formatMoney(cashToBusiness(order))} a ${order.businessName} ahora y al entregar te quedas con los ${formatMoney(order.total)} que cobres. Ya no regresas al negocio.\n\nOjo: si no logras entregar (el cliente no está, no contesta o no lo recibe), tendrás que pedirle al negocio que te devuelva el dinero. Confirma solo si ya se los diste.`,
			() => handCash([order.id]),
			"warning",
		);

	const primary =
		order.status === "assigned"
			? { title: "Confirmar recolección", loading: busy, onPress: () => void leave() }
			: order.status === "in_transit"
				? { title: "Confirmar entrega", loading: busy, onPress: deliver }
				: handOver
					? { title: "Entregué el efectivo", loading: busy, onPress: give }
					: undefined;

	const money =
		order.status === "delivered"
			? order.cashReportOpenAt
				? "Reportaste un problema con el efectivo: el administrador lo revisa."
				: order.cashHandedAt
					? `Marcaste el efectivo como entregado. Falta que ${order.businessName} lo confirme.`
					: `Entrega ${formatMoney(cashToBusiness(order))} al negocio.`
			: order.paymentMethod === "card" && toCollect === 0
				? "Pagado con tarjeta: no cobras nada."
				: order.cashHandedAt
					? `Cobra ${formatMoney(toCollect)}: ya le pagaste al negocio, todo es tuyo.`
					: `Cobra ${formatMoney(toCollect)} al entregar.`;

	const body = (
		<View style={styles.block}>
			{stop && (
				<View style={styles.row}>
					<View style={[styles.dot, { backgroundColor: color }]} />
					<View style={styles.flex}>
						<Text style={{ color: colors.textSecondaryLight, fontSize: FontSize.sm }}>
							Parada {stop.number} de {totalStops} · {STOP_LABEL[stop.type]}
						</Text>
						<Text style={[styles.name, { color: colors.textPrimaryLight }]} numberOfLines={1}>
							{stop.type === "delivery" ? order.clientName : order.businessName}
						</Text>
						<Text style={{ color: colors.textSecondaryLight }} numberOfLines={2}>
							{stop.address || "Sin dirección"}
						</Text>
					</View>
					<TouchableOpacity
						style={[styles.navigate, { backgroundColor: colors.infoLight }]}
						onPress={() => onRoute({ location: stop.location, text: stop.address })}
						accessibilityRole="button"
						accessibilityLabel="Cómo llegar"
					>
						<Ionicons name="navigate-outline" size={22} color={colors.info} />
					</TouchableOpacity>
				</View>
			)}
			<Text style={{ color: colors.textPrimaryLight, fontWeight: FontWeight.semibold }}>{money}</Text>

			{order.status === "in_transit" && order.pinRequired && !pinNeeded && (
				<Text style={{ color: colors.success, fontSize: FontSize.sm }}>El negocio liberó el PIN: confirma la entrega sin código.</Text>
			)}

		</View>
	);
	const bar = (
		<Fragment key={order.id}>
			<ActionBar
				embedded
				primary={primary}
				actions={[
					canPrepay(order) && { label: "Yo lo pago", onPress: prepay },
					{ label: "Ver detalle del pedido", onPress: onDetail },
					inFlight && { label: "Reportar un problema", onPress: () => setSheet("problem") },
					cashDue && !order.cashReportOpenAt && { label: "Reportar problema con el efectivo", onPress: () => setSheet("cash") },
					order.status === "assigned" && !order.cashHandedAt && { label: "Soltar pedido", negative: true, onPress: () => setSheet("release") },
				]}
			>
				{named && (
					<Text style={{ color: colors.textSecondaryLight, fontSize: FontSize.sm }} numberOfLines={1}>
						{order.businessName} · #{shortOrderId(order.id)}
					</Text>
				)}
				{order.status === "in_transit" && pinNeeded && (
					<InputField
						value={pin}
						onChangeText={(t) => setPin(t.replace(/\D/g, "").slice(0, 4))}
						placeholder="PIN del cliente (4 dígitos)"
						keyboardType="number-pad"
						maxLength={4}
						{...keys.last(0)}
						flush
						error={pinMissing && pin.length < 4 ? "Escribe el PIN de 4 dígitos" : null}
					/>
				)}
			</ActionBar>

			<ChoiceSheet
				visible={sheet === "release"}
				title="¿Por qué sueltas el pedido?"
				choices={RELEASE_REASONS}
				notePlaceholder="Cuéntale al negocio (obligatorio si es otro motivo)"
				noteRequiredFor="other"
				confirmLabel="Soltar pedido"
				destructive
				onCancel={() => setSheet(null)}
				onConfirm={(choice, note) => {
					setSheet(null);
					void run(() => releaseOrder(order.id, note ? `${RELEASE_LABELS[choice]}: ${note}` : RELEASE_LABELS[choice]));
				}}
			/>
			<ChoiceSheet
				visible={sheet === "problem"}
				title="¿Qué problema tienes?"
				choices={PROBLEM_KINDS.map((k) => ({ ...k }))}
				notePlaceholder="Detalles (obligatorio si es otro problema)"
				noteRequiredFor="other"
				confirmLabel="Avisar al negocio"
				onCancel={() => setSheet(null)}
				onConfirm={(kind, note) => {
					setSheet(null);
					void run(async () => {
						await reportProblem(order.id, kind as ProblemKind, note || undefined);
						showDialog({ title: "Aviso enviado", message: "El negocio ya sabe del problema.", intent: "success" });
					});
				}}
			/>
			<ChoiceSheet
				visible={sheet === "cash"}
				title="¿Qué problema hay con el efectivo?"
				choices={cashProblemChoices("driver")}
				notePlaceholder="Cuéntale al administrador (obligatorio si es otro problema)"
				noteRequiredFor="other"
				confirmLabel="Enviar reporte"
				onCancel={() => setSheet(null)}
				onConfirm={(kind, note) => {
					setSheet(null);
					void run(async () => {
						await reportCashProblem(order.id, kind, note || undefined);
						showDialog({ title: "Reporte enviado", message: "El administrador revisará el caso y te avisará.", intent: "success" });
					});
				}}
			/>
		</Fragment>
	);

	if (children) return children(body, bar);
	return (
		<View style={styles.block}>
			{body}
			{bar}
		</View>
	);
};

const styles = StyleSheet.create({
	block: { gap: Spacing.sm },
	row: { flexDirection: "row", alignItems: "center", gap: Spacing.sm },
	dot: { width: 14, height: 14, borderRadius: 7 },
	flex: { flex: 1 },
	name: { fontSize: FontSize.lg, fontWeight: FontWeight.bold },
	navigate: { width: 48, height: 48, borderRadius: BorderRadius.md, alignItems: "center", justifyContent: "center" },
});
