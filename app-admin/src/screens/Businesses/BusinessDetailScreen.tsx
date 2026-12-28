import React, { useState } from "react";
import { Linking, StyleSheet, View } from "react-native";
import { Text } from "@coco/shared/components/Typography";
import { FontSize, FontWeight, Spacing } from "@coco/shared/config/theme";
import { useTheme } from "@coco/shared/hooks/useTheme";
import {
	adjustBalance,
	businessAlcohol,
	getBusinessDetail,
	getBusinessStaff,
	listLedger,
	registerBusinessPayment,
	reinstateBusiness,
	setBusinessStatus,
	setFreeShippingSponsor,
	setStaffLimit,
	setStaffStatus,
	transferBusiness,
	warnBusiness,
	type BusinessStatus,
	type StaffMemberAdmin,
} from "@/api/admin";
import { useAdminData } from "@/hooks/useAdminData";
import { useRunAction } from "@/hooks/useRunAction";
import { ActionBar, ActionButton, Avatar, Badge, Body, Card, ErrorState, InfoLine, Loading, SectionTitle, StackScreen } from "@/components/ui";
import { FormModal } from "@/components/FormModal";
import { PromotionModal } from "@/components/PromotionModal";
import { fmtDate, fmtDateTime, money, num, parseAmount } from "@/utils/format";
import { BUSINESS_STATUS, FULFILLMENT, USER_STATUS } from "@/utils/labels";

const LEDGER_KIND: Record<string, string> = {
	platform_fee: "Cuota por pedido",
	free_shipping_credit: "Envío gratis (Coco)",
	card_sale: "Cobro con tarjeta",
	payout: "Depósito de Coco",
	payment: "Pago",
	charge: "Cargo",
	adjustment: "Ajuste",
};

export const BusinessDetailScreen = ({ navigation, route }: any) => {
	const id: string = route.params.id;
	const { colors } = useTheme();
	const { busy, run, confirm } = useRunAction();
	const [paying, setPaying] = useState(false);
	const [promoting, setPromoting] = useState(false);
	const [adjust, setAdjust] = useState<1 | -1 | null>(null);
	const [staffLimitOpen, setStaffLimitOpen] = useState(false);
	const [transferring, setTransferring] = useState(false);
	const [warning, setWarning] = useState<{ link?: string } | null>(null);
	const [suspending, setSuspending] = useState<StaffMemberAdmin | null>(null);
	const { data: alcohol, reload: reloadAlcohol } = useAdminData(() => businessAlcohol(id), [id]);
	const { data: team, reload: reloadTeam } = useAdminData(() => getBusinessStaff(id), [id]);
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
						<ActionButton label="Ver y moderar catálogo" icon="list-outline" onPress={() => navigation.navigate("BusinessCatalog", { id })} />
					</ActionBar>
					<ActionBar>
						<ActionButton label="Tarjeta de sellos" icon="gift-outline" onPress={() => navigation.navigate("BusinessStampCard", { id, name: b.name })} />
					</ActionBar>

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
								label="Reactivar negocio"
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
							<ActionButton label="Pago" icon="cash-outline" tone="success" disabled={busy} onPress={() => setPaying(true)} />
							<ActionButton label="Cargo" icon="add-circle-outline" disabled={busy} onPress={() => setAdjust(1)} />
							<ActionButton label="Abono" icon="remove-circle-outline" disabled={busy} onPress={() => setAdjust(-1)} />
						</ActionBar>
						<ActionBar>
							<ActionButton label="Dar promoción" icon="pricetag-outline" disabled={busy} onPress={() => setPromoting(true)} />
						</ActionBar>
					</Card>

					<SectionTitle>Venta de alcohol</SectionTitle>
					<Card>
						<InfoLine label="Autorizado" value={alcohol ? "Sí" : "No"} />
						<ActionBar>
							<ActionButton
								label={alcohol ? "Retirar permiso" : "Autorizar"}
								icon="wine-outline"
								tone={alcohol ? "error" : "success"}
								disabled={busy || alcohol === undefined || alcohol === null}
								onPress={() =>
									confirm({
										title: "Venta de alcohol",
										message: alcohol
											? `${b.name} ya no podrá vender sus productos con alcohol.`
											: `Autoriza solo si ya revisaste la licencia vigente de ${b.name} para vender alcohol.`,
										action: () => businessAlcohol(id, !alcohol),
										onDone: reloadAlcohol,
									})
								}
							/>
						</ActionBar>
					</Card>

					<SectionTitle>Envío</SectionTitle>
					<Card>
						<InfoLine label="Tarifa de envío" value={b.own_delivery_pricing ? "Propia del negocio" : "De la app"} />
						<InfoLine label="Envío gratis" value={b.free_shipping_min === null ? "No ofrece" : b.free_shipping_min === 0 ? "Siempre" : `Desde ${money(b.free_shipping_min)}`} />
						{b.free_shipping_min !== null && (
							<InfoLine label="Lo paga" value={b.free_shipping_sponsor === "coco" ? "Coco (se abona a su saldo)" : "El negocio"} />
						)}
						<ActionBar>
							<ActionButton
								label={b.free_shipping_sponsor === "coco" ? "Que lo pague el negocio" : "Que lo pague Coco"}
								icon="gift-outline"
								disabled={busy || b.own_delivery_pricing}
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

					<SectionTitle>Equipo (trabajadores)</SectionTitle>
					<Card>
						<InfoLine label="Límite de trabajadores" value={team ? num(team.max_staff) : "—"} />
						{!team || team.staff.length === 0 ? (
							<Text style={[styles.sub, { color: colors.textSecondaryLight }]}>Sin trabajadores.</Text>
						) : (
							team.staff.map((m) => (
								<View key={m.id} style={styles.staffRow}>
									<InfoLine label={m.name ?? "Trabajador"} value={`${m.phone ?? m.email ?? ""} · ${Object.values(m.permissions).filter(Boolean).length} permisos`} />
									<Badge
										label={m.status === "pending" ? "Invitación pendiente" : m.status === "suspended" ? "Suspendido" : "Activo"}
										tone={m.status === "active" ? "success" : m.status === "suspended" ? "error" : "warning"}
									/>
									<ActionBar>
										{m.status === "active" && (
											<ActionButton label="Suspender" icon="pause-circle-outline" tone="error" disabled={busy} onPress={() => setSuspending(m)} />
										)}
										{m.status === "suspended" && (
											<ActionButton
												label="Restablecer"
												icon="play-circle-outline"
												tone="success"
												disabled={busy}
												onPress={() =>
													confirm({
														title: "Restablecer trabajador",
														message: `${m.name ?? "El trabajador"} podrá volver a trabajar en ${b.name}.`,
														action: () => setStaffStatus(m.id, false),
														successMessage: "Se avisó al trabajador y al dueño.",
														onDone: reloadTeam,
													})
												}
											/>
										)}
										<ActionButton label="Advertir" icon="warning-outline" disabled={busy} onPress={() => setWarning({ link: m.id })} />
										<ActionButton label="Ver cuenta" icon="person-outline" iconOnly onPress={() => navigation.navigate("UserDetail", { id: m.user_id })} />
									</ActionBar>
								</View>
							))
						)}
						<ActionBar>
							<ActionButton label="Cambiar límite" icon="options-outline" disabled={busy} onPress={() => setStaffLimitOpen(true)} />
							<ActionButton label="Advertir al dueño" icon="warning-outline" disabled={busy} onPress={() => setWarning({})} />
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
							<ActionButton label="Transferir" icon="swap-horizontal-outline" tone="error" disabled={busy} onPress={() => setTransferring(true)} />
						</ActionBar>
					</Card>
				</Body>
			)}

			<FormModal
				visible={transferring}
				title="Transferir negocio"
				message={`${b?.name ?? "El negocio"} pasará a otra cuenta con su catálogo, configuración y saldo${b && b.weekly_debt > 0 ? ` (debe ${money(b.weekly_debt)})` : ""}. Se cancelan los pedidos abiertos y se borran los datos bancarios, el equipo y los repartidores propios.`}
				confirmText="Transferir"
				loading={busy}
				fields={[{ key: "email", type: "text", label: "Correo del nuevo dueño (ya registrado)", required: true, minLength: 5, maxLength: 120 }]}
				onClose={() => setTransferring(false)}
				onSubmit={(v) => {
					const email = String(v.email).trim();
					confirm({
						title: "¿Transferir el negocio?",
						message: `El nuevo dueño será ${email}. No se puede deshacer desde aquí.`,
						intent: "error",
						confirmText: "Transferir",
						action: () => transferBusiness(id, email),
						successMessage: "Negocio transferido. Se avisó al nuevo dueño.",
						onDone: () => {
							setTransferring(false);
							reload();
							reloadTeam();
						},
					});
				}}
			/>
			<FormModal
				visible={staffLimitOpen}
				title="Límite de trabajadores"
				message={team ? `Ahora: ${team.max_staff}. Cuenta trabajadores activos e invitaciones pendientes.` : undefined}
				confirmText="Guardar"
				loading={busy}
				fields={[{ key: "limit", type: "number", label: "Máximo de trabajadores (0 a 1000)", required: true, decimals: 0, max: 1000, initial: team ? String(team.max_staff) : "100" }]}
				onClose={() => setStaffLimitOpen(false)}
				onSubmit={async (v) => {
					const limit = Number(String(v.limit).trim());
					if (!Number.isInteger(limit) || limit < 0 || limit > 1000) return run(async () => { throw new Error("Escribe un número entero entre 0 y 1000."); });
					if (await run(() => setStaffLimit(id, limit), "Límite actualizado.")) {
						setStaffLimitOpen(false);
						reloadTeam();
					}
				}}
			/>
			<FormModal
				visible={suspending !== null}
				title="Suspender trabajador"
				message={suspending ? `${suspending.name ?? "El trabajador"} perderá el acceso a ${b?.name ?? "este negocio"}. Se avisa a él y al dueño.` : undefined}
				confirmText="Suspender"
				loading={busy}
				fields={[{ key: "note", type: "multiline", label: "Motivo (opcional)", placeholder: "Ej. Uso indebido de la cuenta", maxLength: 200 }]}
				onClose={() => setSuspending(null)}
				onSubmit={async (v) => {
					if (!suspending) return;
					if (await run(() => setStaffStatus(suspending.id, true, String(v.note ?? "").trim() || undefined), "Trabajador suspendido.")) {
						setSuspending(null);
						reloadTeam();
					}
				}}
			/>
			<FormModal
				visible={warning !== null}
				title="Advertir al dueño"
				message="Le llega una notificación con este mensaje y queda en la auditoría."
				confirmText="Enviar aviso"
				loading={busy}
				fields={[{ key: "message", type: "multiline", label: "Mensaje (5 a 500 caracteres)", required: true, minLength: 5, maxLength: 500 }]}
				onClose={() => setWarning(null)}
				onSubmit={async (v) => {
					const message = String(v.message).trim();
					if (message.length < 5) return run(async () => { throw new Error("Escribe al menos 5 caracteres."); });
					if (await run(() => warnBusiness(id, message, warning?.link), "Aviso enviado al dueño.")) setWarning(null);
				}}
			/>
			<PromotionModal visible={promoting} target={{ businessId: id, name: b?.name ?? "este negocio" }} onClose={() => setPromoting(false)} />
			<FormModal
				visible={paying}
				title="Registrar pago"
				message={b ? (b.weekly_debt < 0 ? `Saldo a favor: ${money(-b.weekly_debt)}` : `Adeudo actual: ${money(b.weekly_debt)}`) : undefined}
				confirmText="Registrar"
				loading={busy}
				fields={[{ key: "amount", type: "number", label: "Monto recibido (MXN)", required: true, min: 0.01, max: 1000000, initial: b && b.weekly_debt > 0 ? String(b.weekly_debt) : "", hint: "Se descuenta del adeudo y queda la fecha del pago." }]}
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
					{ key: "amount", type: "number", label: "Monto (MXN)", required: true, min: 0.01, max: 1000000 },
					{ key: "note", type: "multiline", label: "Motivo", required: true, maxLength: 200, placeholder: "Ej. Corrección de un envío" },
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
	staffRow: { gap: 4, paddingTop: Spacing.sm },
});
