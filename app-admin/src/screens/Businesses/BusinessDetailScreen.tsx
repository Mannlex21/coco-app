import React, { useState } from "react";
import { Linking, StyleSheet, View } from "react-native";
import { Text } from "@coco/shared/components/Typography";
import { FontSize, FontWeight, Spacing } from "@coco/shared/config/theme";
import { useTheme } from "@coco/shared/hooks/useTheme";
import {
	adjustBalance,
	getBusinessDetail,
	listLedger,
	registerBusinessPayment,
	reinstateBusiness,
	setBusinessStatus,
	setFreeShippingSponsor,
	type BusinessStatus,
} from "@/api/admin";
import { useAdminData } from "@/hooks/useAdminData";
import { useRunAction } from "@/hooks/useRunAction";
import { ActionBar, ActionButton, Avatar, Badge, Body, Card, ErrorState, InfoLine, Loading, SectionTitle, StackScreen } from "@/components/ui";
import { FormModal } from "@/components/FormModal";
import { fmtDate, fmtDateTime, money, num, parseAmount } from "@/utils/format";
import { BUSINESS_STATUS, FULFILLMENT, USER_STATUS } from "@/utils/labels";

const LEDGER_KIND: Record<string, string> = {
	platform_fee: "Cuota por pedido",
	free_shipping_credit: "Envío gratis (Coco)",
	payment: "Pago",
	charge: "Cargo",
	adjustment: "Ajuste",
};
const DELIVERY_MODE: Record<string, string> = { own: "Repartidores propios", independent: "Independientes", both: "Propios e independientes" };

export const BusinessDetailScreen = ({ navigation, route }: any) => {
	const id: string = route.params.id;
	const { colors } = useTheme();
	const { busy, run, confirm } = useRunAction();
	const [paying, setPaying] = useState(false);
	const [adjust, setAdjust] = useState<1 | -1 | null>(null);
	const { data: ledger, reload: reloadLedger } = useAdminData(() => listLedger(id), [id]);
	const { data: b, loading, error, refreshing, refresh, reload } = useAdminData(() => getBusinessDetail(id), [id]);

	const change = (status: BusinessStatus, title: string, message: string, intent: "primary" | "warning" | "error" = "primary") =>
		confirm({
			title,
			message,
			intent,
			confirmText: "Confirmar",
			action: () => setBusinessStatus(id, status),
			successMessage: "Se avisó al dueño.",
			onDone: reload,
		});

	const openUrl = (url: string) => Linking.openURL(url).catch(() => {});

	return (
		<StackScreen title="Negocio" onBack={navigation.goBack}>
			{loading ? (
				<Loading />
			) : error || !b ? (
				<ErrorState message={error ?? ""} onRetry={reload} />
			) : (
				<Body refreshing={refreshing} onRefresh={refresh}>
					<View style={styles.head}>
						<Avatar business name={b.name} uri={b.logo_url} size={64} />
						<View style={styles.headText}>
							<Text style={[styles.name, { color: colors.textPrimaryLight }]}>{b.name}</Text>
							<Badge label={BUSINESS_STATUS[b.status]?.label ?? b.status} tone={BUSINESS_STATUS[b.status]?.tone} />
							<Text style={[styles.sub, { color: colors.textSecondaryLight }]}>
								{b.is_open ? "Abierto ahora" : "Cerrado ahora"}
							</Text>
						</View>
					</View>

					<ActionBar>
						{b.status === "pending_approval" && (
							<>
								<ActionButton label="Aprobar" icon="checkmark" tone="success" filled disabled={busy} onPress={() => change("active", "Aprobar negocio", `${b.name} podrá recibir pedidos.`)} />
								<ActionButton label="Rechazar" icon="close" tone="error" disabled={busy} onPress={() => change("inactive", "Rechazar negocio", `${b.name} quedará inactivo.`, "error")} />
							</>
						)}
						{b.status === "active" && (
							<>
								<ActionButton label="Suspender" icon="pause-circle-outline" tone="error" disabled={busy} onPress={() => change("suspended", "Suspender negocio", `${b.name} se cerrará y dejará de recibir pedidos.`, "error")} />
								<ActionButton label="Desactivar" icon="eye-off-outline" disabled={busy} onPress={() => change("inactive", "Desactivar negocio", `${b.name} dejará de aparecer para los clientes.`, "warning")} />
							</>
						)}
						{b.status === "suspended" && (
							<ActionButton
								label="Reactivar (reinicia faltas)"
								icon="play-circle-outline"
								tone="success"
								filled
								disabled={busy}
								onPress={() =>
									confirm({
										title: "Reactivar negocio",
										message: `${b.name} volverá a operar y se reiniciará su conteo de citas sin confirmar.`,
										action: () => reinstateBusiness(id),
										successMessage: "Se avisó al dueño.",
										onDone: reload,
									})
								}
							/>
						)}
						{b.status === "inactive" && (
							<ActionButton label="Activar" icon="play-circle-outline" tone="success" filled disabled={busy} onPress={() => change("active", "Activar negocio", `${b.name} volverá a recibir pedidos.`)} />
						)}
					</ActionBar>

					<SectionTitle>Cobranza</SectionTitle>
					<Card>
						<InfoLine label={b.weekly_debt < 0 ? "Saldo a favor" : "Saldo por pagar"} value={money(Math.abs(b.weekly_debt))} strong />
						<InfoLine label="Último pago" value={fmtDate(b.last_payment_date)} />
						<InfoLine label="Fecha límite" value={fmtDate(b.payment_deadline)} />
						<InfoLine label="Comisiones generadas" value={money(b.fees_total)} />
						<ActionBar>
							<ActionButton label="Registrar pago" icon="cash-outline" tone="success" disabled={busy} onPress={() => setPaying(true)} />
							<ActionButton label="Cargo" icon="add-circle-outline" disabled={busy} onPress={() => setAdjust(1)} />
							<ActionButton label="Abono" icon="remove-circle-outline" disabled={busy} onPress={() => setAdjust(-1)} />
						</ActionBar>
					</Card>

					<SectionTitle>Envío</SectionTitle>
					<Card>
						<InfoLine label="Reparte con" value={DELIVERY_MODE[b.delivery_mode] ?? b.delivery_mode} />
						<InfoLine label="Envío gratis" value={b.free_shipping_min === null ? "No ofrece" : b.free_shipping_min === 0 ? "Siempre" : `Desde ${money(b.free_shipping_min)}`} />
						{b.free_shipping_min !== null && (
							<InfoLine label="Lo paga" value={b.free_shipping_sponsor === "coco" ? "Coco (se abona a su saldo)" : "El negocio"} />
						)}
						<ActionBar>
							<ActionButton
								label={b.free_shipping_sponsor === "coco" ? "Que lo pague el negocio" : "Que lo pague Coco"}
								icon="gift-outline"
								disabled={busy || b.delivery_mode === "own"}
								onPress={() =>
									confirm({
										title: "Envío gratis",
										message: b.free_shipping_sponsor === "coco"
											? `${b.name} absorberá el envío gratis.`
											: `Coco abonará a ${b.name} el envío gratis de los pedidos que lleve un repartidor independiente (con el tope semanal de Ajustes).`,
										action: () => setFreeShippingSponsor(id, b.free_shipping_sponsor === "coco" ? "business" : "coco"),
										onDone: reload,
									})
								}
							/>
						</ActionBar>
					</Card>

					<SectionTitle>Movimientos de saldo</SectionTitle>
					<Card>
						{!ledger || ledger.length === 0 ? (
							<Text style={[styles.sub, { color: colors.textSecondaryLight }]}>Aún no hay movimientos.</Text>
						) : (
							ledger.map((l) => (
								<InfoLine
									key={l.id}
									label={`${fmtDateTime(l.created_at)} · ${l.note ?? LEDGER_KIND[l.kind] ?? l.kind}`}
									value={`${l.amount > 0 ? "+" : "-"}${money(Math.abs(l.amount))}`}
								/>
							))
						)}
					</Card>

					<SectionTitle>Actividad</SectionTitle>
					<Card>
						<InfoLine label="Pedidos totales" value={num(b.orders_total)} />
						<InfoLine label="Entregados" value={num(b.orders_delivered)} />
						<InfoLine label="Cancelados" value={num(b.orders_cancelled)} />
						<InfoLine label="Pedidos (30 días)" value={num(b.orders_30d)} />
						<InfoLine label="Ventas (30 días)" value={money(b.sales_30d)} />
						<InfoLine label="Productos / servicios" value={num(b.products)} />
						<InfoLine label="Repartidores propios" value={num(b.drivers_linked)} />
						<InfoLine label="Calificación" value={b.rating ? b.rating.toFixed(1) : "Sin calificar"} />
					</Card>

					<SectionTitle>Datos del negocio</SectionTitle>
					<Card>
						{!!b.description && <Text style={[styles.sub, { color: colors.textPrimaryLight }]}>{b.description}</Text>}
						<InfoLine label="Teléfono" value={b.phone} />
						<InfoLine label="Dirección" value={b.address} />
						<InfoLine label="Atiende con" value={b.fulfillment_modes.map((m) => FULFILLMENT[m] ?? m).join(", ") || "—"} />
						<InfoLine label="Pedido mínimo" value={money(b.min_order)} />
						{b.fulfillment_modes.includes("service") && <InfoLine label="Apartado de citas" value={money(b.deposit_amount)} />}
						<InfoLine label="Zona horaria" value={b.timezone} />
						<InfoLine label="Registrado" value={fmtDate(b.created_at)} />
						<ActionBar>
							<ActionButton label="Llamar" icon="call-outline" onPress={() => openUrl(`tel:${b.phone}`)} />
							<ActionButton label="WhatsApp" icon="logo-whatsapp" onPress={() => openUrl(`https://wa.me/52${b.phone.replace(/\D/g, "").slice(-10)}`)} />
						</ActionBar>
					</Card>

					<SectionTitle>Dueño</SectionTitle>
					<Card>
						<InfoLine label="Nombre" value={b.owner.name ?? "—"} />
						<InfoLine label="Correo" value={b.owner.email ?? "—"} />
						<InfoLine label="Teléfono" value={b.owner.phone ?? "—"} />
						<View style={styles.ownerStatus}>
							<Badge
								label={`Cuenta ${USER_STATUS[(b.owner.status as "active" | "suspended") ?? "active"]?.label.toLowerCase() ?? ""}`}
								tone={USER_STATUS[(b.owner.status as "active" | "suspended") ?? "active"]?.tone}
							/>
						</View>
						<ActionBar>
							<ActionButton label="Ver cuenta" icon="person-outline" onPress={() => navigation.navigate("UserDetail", { id: b.owner.id })} />
						</ActionBar>
					</Card>
				</Body>
			)}

			<FormModal
				visible={paying}
				title="Registrar pago"
				message={b ? `Adeudo actual: ${money(b.weekly_debt)}` : undefined}
				confirmText="Registrar"
				loading={busy}
				fields={[{ key: "amount", type: "number", label: "Monto recibido (MXN)", required: true, initial: b ? String(b.weekly_debt) : "", hint: "Se descuenta del adeudo y queda la fecha del pago." }]}
				onClose={() => setPaying(false)}
				onSubmit={async (v) => {
					const amount = parseAmount(String(v.amount));
					if (!(amount > 0)) return run(async () => { throw new Error("Escribe un monto mayor a 0."); });
					if (amount > 1000000 || Math.abs(Math.round(amount * 100) - amount * 100) > 1e-6) return run(async () => { throw new Error("El monto debe ser de hasta $1,000,000 con máximo 2 decimales."); });
					const ok = await run(() => registerBusinessPayment(id, amount), "Pago registrado.");
					if (ok) {
						setPaying(false);
						reload();
						reloadLedger();
					}
				}}
			/>
			<FormModal
				visible={adjust !== null}
				title={adjust === 1 ? "Cargo manual" : "Abono manual"}
				message={adjust === 1 ? "Suma al saldo que el negocio debe." : "Resta del saldo (o lo deja a favor)."}
				confirmText="Guardar"
				loading={busy}
				fields={[
					{ key: "amount", type: "number", label: "Monto (MXN)", required: true },
					{ key: "note", type: "multiline", label: "Motivo", required: true, placeholder: "Ej. Corrección de un envío" },
				]}
				onClose={() => setAdjust(null)}
				onSubmit={async (v) => {
					const amount = parseAmount(String(v.amount));
					if (!(amount > 0)) return run(async () => { throw new Error("Escribe un monto mayor a 0."); });
					const ok = await run(() => adjustBalance(id, amount * (adjust ?? 1), String(v.note)), "Saldo ajustado.");
					if (ok) {
						setAdjust(null);
						reload();
						reloadLedger();
					}
				}}
			/>
		</StackScreen>
	);
};

const styles = StyleSheet.create({
	head: { flexDirection: "row", alignItems: "center", gap: Spacing.md },
	headText: { flex: 1, gap: 4 },
	name: { fontSize: FontSize.xxl, fontWeight: FontWeight.black },
	sub: { fontSize: FontSize.md },
	ownerStatus: { alignItems: "flex-start" },
});
