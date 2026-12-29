import React, { useState } from "react";
import { StyleSheet } from "react-native";
import { Text } from "@coco/shared/components/Typography";
import { AppSwitch } from "@coco/shared/components/AppSwitch";
import { FontSize, FontWeight } from "@coco/shared/config/theme";
import { useTheme } from "@coco/shared/hooks/useTheme";
import { getCocoBank, listDriverReports, listFeeAlerts, listPaymentReceipts, listPayouts, listSettings, registerPayout, setSetting, type Payout, reviewLoadReport,
	releasePin, resolveErrandReport, reviewReceipt, setCocoBank, type PaymentReceipt } from "@/api/admin";
import { useAdminData } from "@/hooks/useAdminData";
import { useRunAction } from "@/hooks/useRunAction";
import { ActionBar, ActionButton, Body, Card, Empty, ErrorState, InfoLine, ListSearch, Loading, matches, Row, SectionTitle, StackScreen } from "@/components/ui";
import { FormModal } from "@/components/FormModal";
import { ReceiptThumb } from "@/components/ReceiptViewer";
import { fmtDateTime, money } from "@/utils/format";

const load = async () => {
	const [bank, receipts, alerts, reports, payouts, settings] = await Promise.all([
		getCocoBank(),
		listPaymentReceipts(),
		listFeeAlerts(),
		listDriverReports(),
		listPayouts(),
		listSettings(),
	]);
	const cardOn = settings.find((s) => s.key === "billing_card")?.value !== 0;
	return { bank, receipts, alerts, reports, payouts, cardOn };
};

export const BillingScreen = ({ navigation }: any) => {
	const { colors } = useTheme();
	const { busy, run, confirm } = useRunAction();
	const { data, loading, error, refreshing, refresh, reload } = useAdminData(load, []);
	const [editingBank, setEditingBank] = useState(false);
	const [paying, setPaying] = useState<Payout | null>(null);
	const [rejecting, setRejecting] = useState<PaymentReceipt | null>(null);
	const [query, setQuery] = useState("");
	const payouts = (data?.payouts ?? []).filter((p) => matches(query, p.name));
	const receipts = (data?.receipts ?? []).filter((r) => matches(query, r.name));
	const reports = (data?.reports ?? []).filter((r) => matches(query, r.client_name, r.driver_name));
	const alerts = (data?.alerts ?? []).filter((a) => matches(query, a.name));
	const total = data ? data.payouts.length + data.receipts.length + data.reports.length + data.alerts.length : 0;

	return (
		<StackScreen title="Cobranza" onBack={navigation.goBack}>
			{loading ? (
				<Loading />
			) : error || !data ? (
				<ErrorState message={error ?? ""} onRetry={reload} />
			) : (
				<>
				<ListSearch value={query} onChange={setQuery} placeholder="Buscar por nombre" count={total} />
				<Body refreshing={refreshing} onRefresh={refresh}>
					<Card style={styles.flush}>
						<Row
							title="Cuenta donde te pagan"
							subtitle={data.bank.clabe ? `${data.bank.holder} · ${data.bank.name} · ${data.bank.clabe}` : "Sin capturar: nadie sabe a dónde pagar"}
							onPress={() => setEditingBank(true)}
						/>
						<Row
							last
							title="Adeudo con tarjeta"
							subtitle="La comisión de esos pagos la pagas tú"
							right={
								<AppSwitch
									accessibilityLabel="Adeudo con tarjeta"
									value={data.cardOn}
									disabled={busy}
									onValueChange={async (on) => {
										if (await run(() => setSetting("billing_card", on ? 1 : 0))) reload();
									}}
								/>
							}
						/>
					</Card>

					{payouts.length > 0 && <SectionTitle>Por depositar</SectionTitle>}
					{payouts.map((p) => (
						<Card key={p.id}>
							<Text style={[styles.name, { color: colors.textPrimaryLight }]}>
								{p.name} {p.is_driver ? "(repartidor)" : "(negocio)"}
							</Text>
							<InfoLine label="Saldo a su favor" value={money(p.amount)} strong />
							<InfoLine
								label="CLABE"
								value={p.clabe ? `${p.clabe} · ${p.bank_name ?? ""} · ${p.account_holder ?? ""}` : "Sin registrar"}
							/>
							<ActionBar>
								<ActionButton
									label="Registrar depósito"
									icon="checkmark"
									tone="success"
									disabled={busy || !p.clabe}
									onPress={() => setPaying(p)}
								/>
							</ActionBar>
						</Card>
					))}

					<SectionTitle>Comprobantes por revisar</SectionTitle>
					{receipts.length === 0 ? (
						<Empty icon="receipt-outline" title="Sin comprobantes" />
					) : (
						receipts.map((r) => (
							<Card key={r.id}>
								<Text style={[styles.name, { color: colors.textPrimaryLight }]}>
									{r.name} {r.is_driver ? "(repartidor)" : "(negocio)"}
								</Text>
								<InfoLine label="Dice que pagó" value={money(r.amount)} strong />
								<InfoLine label="Saldo actual" value={money(r.balance)} />
								<InfoLine label="Enviado" value={fmtDateTime(r.created_at)} />
								<ReceiptThumb src={r.image_path} />
								<ActionBar>
									<ActionButton
										label="Aprobar"
										icon="checkmark"
										tone="success"
										filled
										disabled={busy}
										onPress={() =>
											confirm({
												title: "Aprobar pago",
												message: `Se abonan ${money(r.amount)} a ${r.name}. Confirma antes que el dinero llegó a tu cuenta.`,
												intent: "primary",
												confirmText: "Aprobar",
												action: () => reviewReceipt(r.id, true),
												onDone: reload,
											})
										}
									/>
									<ActionButton label="Rechazar" icon="close" tone="error" disabled={busy} onPress={() => setRejecting(r)} />
								</ActionBar>
							</Card>
						))
					)}

					{reports.length > 0 && <SectionTitle>Reportes de pedidos, mandados, fletes y esperas</SectionTitle>}
					{reports.map((r) => (
						<Card key={`${r.kind}-${r.id}`}>
							<Text style={[styles.name, { color: colors.textPrimaryLight }]}>
								{r.kind === "order" ? `Pedido de ${r.client_name ?? "cliente"}` : r.kind === "errand" ? `Mandado de ${r.client_name ?? "cliente"} con ${r.driver_name}` : r.kind === "load" ? `${r.driver_name}: la carga no coincide` : `${r.client_name ?? "Cliente"} reportó a ${r.driver_name}`}
							</Text>
							<InfoLine label="Detalle" value={r.note} />
							<InfoLine label="Fecha" value={fmtDateTime(r.happened_at)} />
							{!!r.photo && <ReceiptThumb src={r.photo} label="Foto" />}
							{r.kind === "errand" && r.note.startsWith("PIN: ") && (
								<ActionBar>
									<ActionButton
										label="Liberar PIN"
										icon="lock-open-outline"
										tone="success"
										filled
										disabled={busy}
										onPress={() =>
											confirm({
												title: "Liberar PIN",
												message: "El repartidor podrá confirmar la entrega sin código y se avisa al cliente. Confirma antes que hablaste con quien recibe.",
												intent: "primary",
												confirmText: "Liberar",
												action: () => releasePin(r.id),
												onDone: reload,
											})
										}
									/>
								</ActionBar>
							)}
							{(r.kind === "errand" || r.kind === "order") && (
								<ActionBar>
									<ActionButton
										label="Cerrar reporte"
										icon="checkmark"
										tone="success"
										disabled={busy}
										onPress={async () => {
											if (await run(() => resolveErrandReport(r.id, false))) reload();
										}}
									/>
									<ActionButton
										label={r.kind === "order" ? "Cancelar pedido" : "Cancelar mandado"}
										icon="close"
										tone="error"
										disabled={busy}
										onPress={() =>
											confirm({
												title: r.kind === "order" ? "Cancelar pedido" : "Cancelar mandado",
												message: "Si sigue activo se cancela y se avisa al cliente.",
												intent: "error",
												confirmText: r.kind === "order" ? "Cancelar pedido" : "Cancelar mandado",
												action: () => resolveErrandReport(r.id, true),
												onDone: reload,
											})
										}
									/>
								</ActionBar>
							)}
							{r.kind === "load" && (
								<ActionBar>
									<ActionButton
										label="Procede"
										icon="checkmark"
										tone="success"
										disabled={busy}
										onPress={async () => {
											if (await run(() => reviewLoadReport(r.id, true))) reload();
										}}
									/>
									<ActionButton
										label="No procede"
										icon="close"
										tone="error"
										disabled={busy}
										onPress={() =>
											confirm({
												title: "Reporte no procedente",
												message: `Se le cobra a ${r.driver_name} la comisión de ese flete.`,
												intent: "error",
												confirmText: "Cobrar",
												action: () => reviewLoadReport(r.id, false),
												onDone: reload,
											})
										}
									/>
								</ActionBar>
							)}
						</Card>
					))}

					{alerts.length > 0 && <SectionTitle>Alertas (30 días)</SectionTitle>}
					{alerts.map((a) => (
						<Card key={`${a.kind}-${a.order_id}`}>
							<Text style={[styles.name, { color: colors.textPrimaryLight }]}>{a.name}</Text>
							<InfoLine
								label={a.kind === "received_cancelled" ? "Cancelado, pero el cliente sí lo recibió" : "Cerrado solo a las 24 h"}
								value={money(a.total)}
							/>
							<InfoLine label="Fecha" value={fmtDateTime(a.happened_at)} />
						</Card>
					))}
				</Body>
				</>
			)}

			<FormModal
				visible={editingBank}
				title="Cuenta donde te pagan"
				message="La ven los negocios y repartidores que te deben."
				loading={busy}
				fields={[
					{ key: "name", type: "text", label: "Banco", initial: data?.bank.name ?? "", required: true, maxLength: 60 },
					{ key: "holder", type: "text", label: "Titular", initial: data?.bank.holder ?? "", required: true, maxLength: 100 },
					{ key: "clabe", type: "number", label: "CLABE (18 dígitos)", initial: data?.bank.clabe ?? "", required: true, decimals: 0, minLength: 18, maxLength: 18 },
				]}
				onClose={() => setEditingBank(false)}
				onSubmit={async (v) => {
					const ok = await run(() => setCocoBank({ name: String(v.name), holder: String(v.holder), clabe: String(v.clabe) }));
					if (ok) {
						setEditingBank(false);
						reload();
					}
				}}
			/>
			<FormModal
				visible={!!paying}
				title="Registrar depósito"
				message={`Primero haz la transferencia a ${paying?.name ?? ""}; aquí solo se registra.`}
				confirmText="Registrar"
				loading={busy}
				fields={[
					{ key: "amount", type: "number", label: "Monto depositado (MXN)", initial: String(paying?.amount ?? ""), required: true, min: 0.01, max: paying?.amount },
					{ key: "reference", type: "text", label: "Referencia o clave de rastreo", required: true, minLength: 4, maxLength: 60 },
				]}
				onClose={() => setPaying(null)}
				onSubmit={async (v) => {
					if (!paying) return;
					if (await run(() => registerPayout(paying, Number(v.amount), String(v.reference)))) {
						setPaying(null);
						reload();
					}
				}}
			/>
			<FormModal
				visible={!!rejecting}
				title="Rechazar comprobante"
				message="Le llega este motivo."
				confirmText="Rechazar"
				loading={busy}
				fields={[{ key: "note", type: "multiline", label: "Motivo", required: true, maxLength: 200 }]}
				onClose={() => setRejecting(null)}
				onSubmit={async (v) => {
					if (!rejecting) return;
					if (await run(() => reviewReceipt(rejecting.id, false, String(v.note)))) {
						setRejecting(null);
						reload();
					}
				}}
			/>
		</StackScreen>
	);
};

const styles = StyleSheet.create({
	flush: { paddingVertical: 0, gap: 0 },
	name: { fontSize: FontSize.lg, fontWeight: FontWeight.bold },
});
