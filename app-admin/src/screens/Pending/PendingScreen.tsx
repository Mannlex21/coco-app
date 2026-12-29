import { AppSwitch } from "@coco/shared/components/AppSwitch";
import React, { useCallback, useEffect, useState } from "react";
import { FlatList, RefreshControl, StyleSheet, View  } from "react-native";
import { useNavigation, useRoute } from "@react-navigation/native";
import { Text } from "@coco/shared/components/Typography";
import { FontSize, Spacing } from "@coco/shared/config/theme";
import { useTheme } from "@coco/shared/hooks/useTheme";
import {
	getDashboard,
	listAdminAccessRequests,
	listBusinesses,
	listCardRefunds,
	listCashReports,
	listClientReports,
	listContentReports,
	resolveContentReport,
	listDriverRequests,
	listReports,
	listReviewReports,
	resolveReviewReport,
	resolveCashReport,
	resolveClientReport,
	resolveReport,
	retryCardRefund,
	reviewAdminAccess,
	reviewDriver,
	setBusinessStatus,
	type AdminAccessRequest,
	type AdminBusiness,
	type CardRefund,
	type CashReport,
	type ClientReport,
	type DriverRequest,
	type ServiceReport,
} from "@/api/admin";
import { useAdminData, usePagedList } from "@/hooks/useAdminData";
import { useRunAction } from "@/hooks/useRunAction";
import { ActionBar, ActionButton, Badge, Card, Empty, ErrorState, InfoLine, Loading, TabScreen } from "@/components/ui";
import { useTabBarClearance } from "@coco/shared/hooks/useTabBarClearance";
import { useIsWide } from "@coco/shared/hooks/useIsTablet";
import { AccessGrid, useBackToGrid, type Access } from "@/components/AccessGrid";
import { FormModal, type FormField, type FormValues } from "@/components/FormModal";
import { ReceiptThumb } from "@/components/ReceiptViewer";
import { fmtDate, fmtDateTime, money, parseAmount } from "@/utils/format";

type Section = "businesses" | "drivers" | "admins" | "reports" | "noshows" | "cash" | "refunds" | "reviews" | "content" | "history";

export const PendingScreen = () => {
	const route = useRoute<any>();
	// null = la cuadrícula de accesos.
	const [section, setSection] = useState<Section | null>(null);
	// Los accesos del Resumen abren directo la sección que corresponde.
	useEffect(() => {
		if (route.params?.section) setSection(route.params.section);
	}, [route.params?.section, route.params?.nonce]);
	const closeSection = useCallback(() => setSection(null), []);
	useBackToGrid(section !== null, closeSection);
	const { data: counts, reload } = useAdminData(getDashboard, []);
	const { data: driverRequests, reload: reloadDrivers } = useAdminData(() => listDriverRequests(), []);
	const { data: openCash, reload: reloadCash } = useAdminData(() => listCashReports("open"), []);
	const { data: openRefunds, reload: reloadRefunds } = useAdminData(() => listCardRefunds(false), []);
	const driversPending = driverRequests?.filter((d) => d.approval === "pending").length;
	const { data: adminRequests, reload: reloadAdmins } = useAdminData(() => listAdminAccessRequests(), []);
	const adminsPending = adminRequests?.filter((r) => r.status === "pending").length;

	const accesses: { value: Section; label: string; icon: Access<Section>["icon"]; count?: number }[] = [
		{ value: "businesses", label: "Negocios", icon: "storefront-outline", count: counts?.businesses_pending },
		{ value: "drivers", label: "Repartidores", icon: "bicycle-outline", count: driversPending },
		{ value: "admins", label: "Administradores", icon: "shield-checkmark-outline", count: adminsPending },
		{ value: "reports", label: "Reembolsos", icon: "alert-circle-outline", count: counts?.reports_open },
		{ value: "noshows", label: "Inasistencias", icon: "person-remove-outline", count: counts?.client_reports_open },
		{ value: "cash", label: "Efectivo", icon: "cash-outline", count: openCash?.length },
		{ value: "refunds", label: "Devoluciones", icon: "return-up-back-outline", count: openRefunds?.length },
		{ value: "reviews", label: "Reseñas", icon: "star-outline", count: counts?.review_reports_open },
		{ value: "content", label: "Contenido", icon: "flag-outline", count: counts?.content_reports_open },
		{ value: "history", label: "Historial", icon: "time-outline" },
	];
	const current = accesses.find((a) => a.value === section);

	return (
		<TabScreen title={current?.label ?? "Pendientes"} onBack={current && closeSection}>
			{!current && (
				<AccessGrid
					accesses={accesses.map((x) => ({ ...x, count: x.value === "history" ? undefined : String(x.count ?? "–"), tone: x.count ? "warning" : undefined }))}
					onPick={setSection}
				/>
			)}
			{section === "businesses" && <PendingBusinesses onChanged={reload} />}
			{section === "drivers" && <DriverRequests onChanged={reloadDrivers} />}
			{section === "admins" && <AdminRequests onChanged={reloadAdmins} />}
			{(section === "reports" || section === "history") && <Reports openOnly={section === "reports"} onChanged={reload} />}
			{section === "noshows" && <ClientReports onChanged={reload} />}
			{section === "cash" && <CashReports onChanged={reloadCash} />}
			{section === "refunds" && <CardRefunds onChanged={reloadRefunds} />}
			{section === "reviews" && <ReviewReports onChanged={reload} />}
			{section === "content" && <ContentReports onChanged={reload} />}
		</TabScreen>
	);
};

// ------------------------------------------------------------------ lista común

function PagedCards<T>({
	list,
	render,
	keyOf,
	emptyTitle,
	emptyText,
}: {
	list: ReturnType<typeof usePagedList<T>>;
	render: (item: T) => React.ReactElement;
	keyOf: (item: T) => string;
	emptyTitle: string;
	emptyText: string;
}) {
	const { colors } = useTheme();
	const tabBarSpace = useTabBarClearance();
	const wide = useIsWide();
	if (list.loading) return <Loading />;
	if (list.error && list.items.length === 0) return <ErrorState message={list.error} onRetry={list.reload} />;
	return (
		<FlatList
			// Cambiar de columnas exige montar la lista de nuevo.
			key={wide ? 2 : 1}
			numColumns={wide ? 2 : 1}
			columnWrapperStyle={wide ? styles.columns : undefined}
			data={list.items}
			keyExtractor={keyOf}
			renderItem={({ item }) => (wide ? <View style={styles.half}>{render(item)}</View> : render(item))}
			contentContainerStyle={[styles.list, { paddingBottom: tabBarSpace }]}
			ItemSeparatorComponent={() => <View style={styles.gap} />}
			ListEmptyComponent={<Empty icon="checkmark-done-outline" title={emptyTitle} text={emptyText} />}
			onEndReached={list.loadMore}
			onEndReachedThreshold={0.4}
			refreshControl={
				<RefreshControl
					refreshing={list.refreshing}
					onRefresh={list.refresh}
					tintColor={colors.textSecondaryLight}
					colors={[colors.textSecondaryLight]}
				/>
			}
		/>
	);
}

// ------------------------------------------------------------------ negocios por aprobar

const PendingBusinesses = ({ onChanged }: { onChanged: () => void }) => {
	const navigation = useNavigation<any>();
	const { colors } = useTheme();
	const { busy, confirm } = useRunAction();
	const list = usePagedList((offset) => listBusinesses({ status: "pending_approval", sort: "recent", offset }), []);

	const decide = (b: AdminBusiness, approve: boolean) =>
		confirm({
			title: approve ? "Aprobar negocio" : "Rechazar negocio",
			message: approve
				? `${b.name} podrá recibir pedidos y se avisará a su dueño.`
				: `${b.name} quedará inactivo y se avisará a su dueño. Podrás reactivarlo después.`,
			confirmText: approve ? "Aprobar" : "Rechazar",
			intent: approve ? "primary" : "error",
			action: () => setBusinessStatus(b.id, approve ? "active" : "inactive"),
			onDone: () => {
				list.reload();
				onChanged();
			},
		});

	return (
		<PagedCards
			list={list}
			keyOf={(b) => b.id}
			emptyTitle="Sin negocios por aprobar"
			emptyText="Los negocios nuevos aparecerán aquí."
			render={(b) => (
				<Card>
					<Text style={[styles.title, { color: colors.textPrimaryLight }]}>{b.name}</Text>
					<InfoLine label="Dueño" value={b.owner_name ?? "—"} />
					<InfoLine label="Correo" value={b.owner_email ?? "—"} />
					<InfoLine label="Teléfono" value={b.phone} />
					<InfoLine label="Dirección" value={b.address} />
					<InfoLine label="Registrado" value={fmtDate(b.created_at)} />
					<ActionBar>
						<ActionButton label="Aprobar" icon="checkmark" tone="success" filled disabled={busy} onPress={() => decide(b, true)} />
						<ActionButton label="Rechazar" icon="close" tone="error" disabled={busy} onPress={() => decide(b, false)} />
						<ActionButton label="Ver detalle" icon="open-outline" iconOnly onPress={() => navigation.navigate("BusinessDetail", { id: b.id })} />
					</ActionBar>
				</Card>
			)}
		/>
	);
};

// ------------------------------------------------------------------ repartidores por aprobar

const VEHICLE_LABEL: Record<string, string> = {
	bicycle: "Bicicleta",
	motorcycle: "Moto",
	car: "Auto",
	pickup: "Camioneta",
	van: "Van",
	truck: "Camión",
};

const DriverRequests = ({ onChanged }: { onChanged: () => void }) => {
	const navigation = useNavigation<any>();
	const { colors } = useTheme();
	const { busy, run, confirm } = useRunAction();
	const [rejecting, setRejecting] = useState<DriverRequest | null>(null);
	const list = usePagedList((offset) => listDriverRequests(offset), []);
	const done = () => {
		list.reload();
		onChanged();
	};

	const approve = (d: DriverRequest) =>
		confirm({
			title: "Aprobar repartidor",
			message: `${d.name ?? d.email ?? "El repartidor"} podrá ponerse En línea y recibir pedidos. Se le avisará.`,
			confirmText: "Aprobar",
			action: () => reviewDriver(d.user_id, true),
			onDone: done,
		});

	return (
		<>
			<PagedCards
				list={list}
				keyOf={(d) => d.user_id}
				emptyTitle="Sin solicitudes de repartidores"
				emptyText="Los repartidores nuevos aparecerán aquí para que los apruebes."
				render={(d) => (
					<Card>
						<View style={styles.head}>
							<Text style={[styles.title, styles.flex, { color: colors.textPrimaryLight }]} numberOfLines={1}>
								{d.name || d.email || "Sin nombre"}
							</Text>
							<Badge label={d.approval === "pending" ? "Por revisar" : "Rechazado"} tone={d.approval === "pending" ? "warning" : "error"} />
						</View>
						<InfoLine label="Correo" value={d.email ?? "—"} />
						<InfoLine label="Teléfono" value={d.phone ?? "—"} />
						<InfoLine
							label="Vehículos"
							value={d.vehicles ? d.vehicles.split(", ").map((t) => VEHICLE_LABEL[t] ?? t).join(", ") : "Ninguno aún"}
						/>
						<InfoLine label="Registrado" value={fmtDate(d.created_at)} />
						{!!d.reject_reason && <Text style={[styles.note, { color: colors.textSecondaryLight }]}>Motivo del rechazo: {d.reject_reason}</Text>}
						<ActionBar>
							<ActionButton label="Aprobar" icon="checkmark" tone="success" filled disabled={busy} onPress={() => approve(d)} />
							{d.approval === "pending" && <ActionButton label="Rechazar" icon="close" tone="error" disabled={busy} onPress={() => setRejecting(d)} />}
							<ActionButton label="Ver cuenta" icon="open-outline" iconOnly onPress={() => navigation.navigate("UserDetail", { id: d.user_id })} />
						</ActionBar>
					</Card>
				)}
			/>
			<FormModal
				visible={!!rejecting}
				title="Rechazar repartidor"
				message={rejecting?.name ?? rejecting?.email ?? undefined}
				confirmText="Rechazar"
				loading={busy}
				fields={[{ key: "reason", type: "multiline", label: "Motivo", required: true, maxLength: 200, hint: "Se le envía al repartidor." }]}
				onClose={() => setRejecting(null)}
				onSubmit={async (v: FormValues) => {
					if (!rejecting) return;
					const ok = await run(() => reviewDriver(rejecting.user_id, false, String(v.reason)));
					if (ok) {
						setRejecting(null);
						done();
					}
				}}
			/>
		</>
	);
};

// ------------------------------------------------------------------ accesos de administración

const AdminRequests = ({ onChanged }: { onChanged: () => void }) => {
	const { colors } = useTheme();
	const { busy, run, confirm } = useRunAction();
	const [rejecting, setRejecting] = useState<AdminAccessRequest | null>(null);
	const list = usePagedList((offset) => listAdminAccessRequests(offset), []);
	const done = () => {
		list.reload();
		onChanged();
	};

	const approve = (r: AdminAccessRequest) =>
		confirm({
			title: "Aprobar administrador",
			message: `${r.name ?? r.email ?? "Esta cuenta"} tendrá acceso completo a la app de administración.`,
			confirmText: "Aprobar",
			action: () => reviewAdminAccess(r.user_id, true),
			onDone: done,
		});

	return (
		<>
			<PagedCards
				list={list}
				keyOf={(r) => r.user_id}
				emptyTitle="Sin solicitudes de acceso"
				emptyText="Las cuentas (nuevas o de otra app) que pidan entrar a administración aparecerán aquí."
				render={(r) => (
					<Card>
						<View style={styles.head}>
							<Text style={[styles.title, styles.flex, { color: colors.textPrimaryLight }]} numberOfLines={1}>
								{r.name || r.email || "Sin nombre"}
							</Text>
							<Badge label={r.status === "pending" ? "Por revisar" : "Rechazado"} tone={r.status === "pending" ? "warning" : "error"} />
						</View>
						<InfoLine label="Correo" value={r.email ?? "—"} />
						<InfoLine label="Solicitó" value={fmtDate(r.created_at)} />
						{!!r.reject_reason && <Text style={[styles.note, { color: colors.textSecondaryLight }]}>Motivo del rechazo: {r.reject_reason}</Text>}
						<ActionBar>
							<ActionButton label="Aprobar" icon="checkmark" tone="success" filled disabled={busy} onPress={() => approve(r)} />
							{r.status === "pending" && <ActionButton label="Rechazar" icon="close" tone="error" disabled={busy} onPress={() => setRejecting(r)} />}
						</ActionBar>
					</Card>
				)}
			/>
			<FormModal
				visible={!!rejecting}
				title="Rechazar acceso"
				message={rejecting?.name ?? rejecting?.email ?? undefined}
				confirmText="Rechazar"
				loading={busy}
				fields={[{ key: "reason", type: "multiline", label: "Motivo", required: true, maxLength: 200 }]}
				onClose={() => setRejecting(null)}
				onSubmit={async (v: FormValues) => {
					if (!rejecting) return;
					const ok = await run(() => reviewAdminAccess(rejecting.user_id, false, String(v.reason)));
					if (ok) {
						setRejecting(null);
						done();
					}
				}}
			/>
		</>
	);
};

// ------------------------------------------------------------------ reportes de citas

const Reports = ({ openOnly, onChanged }: { openOnly: boolean; onChanged: () => void }) => {
	const { colors } = useTheme();
	const navigation = useNavigation<any>();
	const { busy, run } = useRunAction();
	const [resolving, setResolving] = useState<ServiceReport | null>(null);
	const list = usePagedList((offset) => listReports(openOnly ? "open" : null, offset), [openOnly]);

	const fields: FormField[] = [
		{
			key: "decision",
			type: "choice",
			label: "Resolución",
			initial: "upheld",
			options: [
				{ value: "upheld", label: "Procede (razón al cliente)" },
				{ value: "dismissed", label: "No procede" },
			],
		},
		{ key: "sanction", type: "number", label: "Sanción al negocio (MXN)", initial: "0", max: 100000, hint: "Se suma a su adeudo. Solo si el reporte procede." },
		{ key: "suspend", type: "switch", label: "Suspender el negocio", initial: false },
		{ key: "note", type: "multiline", label: "Nota de la resolución", required: true, maxLength: 200, hint: "Queda en el registro de actividad." },
	];

	const STATUS = {
		open: { label: "Abierto", tone: "warning" },
		upheld: { label: "Procedió", tone: "error" },
		dismissed: { label: "Desestimado", tone: "neutral" },
	} as const;

	return (
		<>
			<PagedCards
				list={list}
				keyOf={(r) => r.report_id}
				emptyTitle={openOnly ? "Sin reportes abiertos" : "Aún no hay reportes"}
				emptyText="Los reportes de reembolso de citas aparecerán aquí."
				render={(r) => (
					<Card>
						<View style={styles.head}>
							<Text style={[styles.title, styles.flex, { color: colors.textPrimaryLight }]} numberOfLines={1}>
								{r.business_name}
							</Text>
							<Badge label={STATUS[r.status].label} tone={STATUS[r.status].tone} />
						</View>
						<Text style={[styles.reason, { color: colors.textPrimaryLight }]}>“{r.reason}”</Text>
						<InfoLine label="Cliente" value={r.client_name ?? "—"} />
						{!!r.client_phone && <InfoLine label="Teléfono" value={r.client_phone} />}
						<InfoLine label="Apartado" value={money(r.deposit_amount)} />
						<InfoLine label="Reembolso" value={r.deposit_refund ?? "—"} />
						<InfoLine label="Reportado" value={fmtDateTime(r.created_at)} />
						{!!r.refund_evidence_url && <ReceiptThumb src={r.refund_evidence_url} label="Comprobante del negocio" />}
						{r.status !== "open" && (
							<>
								{!!r.admin_note && <Text style={[styles.note, { color: colors.textSecondaryLight }]}>Nota: {r.admin_note}</Text>}
								{r.sanction_amount > 0 && <InfoLine label="Sanción" value={money(r.sanction_amount)} />}
							</>
						)}
						<ActionBar>
							{r.status === "open" && <ActionButton label="Resolver" icon="hammer-outline" tone="warning" filled disabled={busy} onPress={() => setResolving(r)} />}
							<ActionButton label="Ver negocio" icon="open-outline" onPress={() => navigation.navigate("BusinessDetail", { id: r.business_id })} />
						</ActionBar>
					</Card>
				)}
			/>
			<FormModal
				visible={!!resolving}
				title="Resolver reporte"
				message={resolving?.business_name}
				fields={fields}
				confirmText="Resolver"
				loading={busy}
				onClose={() => setResolving(null)}
				onSubmit={async (v: FormValues) => {
					if (!resolving) return;
					const upheld = v.decision === "upheld";
					const sanction = parseAmount(String(v.sanction || "0"));
					if (Number.isNaN(sanction) || sanction < 0) return run(async () => { throw new Error("La sanción debe ser un monto válido."); });
					const ok = await run(() =>
						resolveReport({
							id: resolving.report_id,
							upheld,
							note: String(v.note),
							sanction: upheld ? sanction : 0,
							suspend: upheld && !!v.suspend,
						}),
					);
					if (ok) {
						setResolving(null);
						list.reload();
						onChanged();
					}
				}}
			/>
		</>
	);
};

// ------------------------------------------------------------------ inasistencias de clientes

const ClientReports = ({ onChanged }: { onChanged: () => void }) => {
	const { colors } = useTheme();
	const { busy, run } = useRunAction();
	const [resolving, setResolving] = useState<ClientReport | null>(null);
	const [showAll, setShowAll] = useState(false);
	const list = usePagedList((offset) => listClientReports(showAll ? null : "open", offset), [showAll]);

	const fields: FormField[] = [
		{
			key: "decision",
			type: "choice",
			label: "Resolución",
			initial: "warning",
			options: [
				{ value: "warning", label: "Procede: advertencia al cliente" },
				{ value: "suspend", label: "Procede: suspender su cuenta" },
				{ value: "dismissed", label: "No procede" },
			],
		},
		{ key: "note", type: "multiline", label: "Nota de la resolución", required: true, maxLength: 200, hint: "Queda en el registro de actividad." },
	];

	const STATUS = {
		open: { label: "Abierto", tone: "warning" },
		upheld: { label: "Procedió", tone: "error" },
		dismissed: { label: "Desestimado", tone: "neutral" },
	} as const;

	return (
		<>
			{/* Un interruptor y no una segunda lista de pestañas: ya hay una arriba (Negocios / Reembolsos / …). */}
			<View style={styles.switchRow}>
				<Text style={{ color: colors.textPrimaryLight, fontSize: FontSize.md }}>Incluir ya resueltos</Text>
				<AppSwitch
					value={showAll}
					onValueChange={setShowAll}
				/>
			</View>
			<PagedCards
				list={list}
				keyOf={(r) => r.report_id}
				emptyTitle={showAll ? "Aún no hay reportes" : "Sin reportes abiertos"}
				emptyText="Aquí llegan los reportes de negocios contra clientes que no asistieron a una cita sin apartado."
				render={(r) => (
					<Card>
						<View style={styles.head}>
							<Text style={[styles.title, styles.flex, { color: colors.textPrimaryLight }]} numberOfLines={1}>
								{r.client_name ?? "Cliente"}
							</Text>
							<Badge label={STATUS[r.status].label} tone={STATUS[r.status].tone} />
						</View>
						<Text style={[styles.reason, { color: colors.textPrimaryLight }]}>“{r.reason}”</Text>
						<InfoLine label="Negocio" value={r.business_name} />
						{!!r.client_phone && <InfoLine label="Teléfono" value={r.client_phone} />}
						{!!r.scheduled_for && <InfoLine label="Cita" value={fmtDateTime(r.scheduled_for)} />}
						<InfoLine label="Reportado" value={fmtDateTime(r.created_at)} />
						{r.prior_upheld > 0 && (
							<Text style={[styles.note, { color: colors.error }]}>
								Reincidente: {r.prior_upheld} {r.prior_upheld === 1 ? "reporte anterior procedió" : "reportes anteriores procedieron"}.
							</Text>
						)}
						{r.evidence_urls.map((url, i) => (
							<ReceiptThumb key={url} src={url} label={`Evidencia ${i + 1} de ${r.evidence_urls.length}`} />
						))}
						{r.status !== "open" && (
							<>
								{!!r.action && <InfoLine label="Medida" value={r.action === "suspend" ? "Cuenta suspendida" : "Advertencia"} />}
								{!!r.admin_note && <Text style={[styles.note, { color: colors.textSecondaryLight }]}>Nota: {r.admin_note}</Text>}
							</>
						)}
						<ActionBar>
							{r.status === "open" && <ActionButton label="Resolver" icon="hammer-outline" tone="warning" filled disabled={busy} onPress={() => setResolving(r)} />}
						</ActionBar>
					</Card>
				)}
			/>
			<FormModal
				visible={!!resolving}
				title="Resolver reporte"
				message={resolving?.client_name ?? undefined}
				fields={fields}
				confirmText="Resolver"
				loading={busy}
				onClose={() => setResolving(null)}
				onSubmit={async (v: FormValues) => {
					if (!resolving) return;
					const upheld = v.decision !== "dismissed";
					const ok = await run(() =>
						resolveClientReport({
							id: resolving.report_id,
							upheld,
							note: String(v.note),
							action: upheld ? (v.decision as "warning" | "suspend") : null,
						}),
					);
					if (ok) {
						setResolving(null);
						list.reload();
						onChanged();
					}
				}}
			/>
		</>
	);
};

const styles = StyleSheet.create({
	switchRow: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", paddingHorizontal: Spacing.md, paddingVertical: Spacing.xs },
	list: { padding: Spacing.md },
	columns: { gap: Spacing.sm },
	half: { flex: 1, maxWidth: "49.5%" },
	gap: { height: Spacing.md },
	flex: { flex: 1 },
	head: { flexDirection: "row", alignItems: "center", gap: Spacing.sm },
	title: { fontSize: FontSize.lg, fontWeight: "700" },
	reason: { fontSize: FontSize.md, fontStyle: "italic" },
	note: { fontSize: FontSize.md },
});

// ------------------------------------------------------------------ efectivo de repartidores independientes

const REFUND_STATUS = {
	refund_failed: { label: "Falló", tone: "warning" },
	refund_pending: { label: "En espera", tone: "neutral" },
	refunded: { label: "Devuelto", tone: "success" },
} as const;

const CardRefunds = ({ onChanged }: { onChanged: () => void }) => {
	const { colors } = useTheme();
	const { busy, run } = useRunAction();
	const [showAll, setShowAll] = useState(false);
	const list = usePagedList((offset) => listCardRefunds(showAll, offset), [showAll]);

	const retry = async (refund: CardRefund) => {
		if (await run(() => retryCardRefund(refund.payment_id))) {
			list.reload();
			onChanged();
		}
	};

	return (
		<>
			<View style={styles.switchRow}>
				<Text style={{ color: colors.textPrimaryLight, fontSize: FontSize.md }}>Incluir ya devueltos</Text>
				<AppSwitch value={showAll} onValueChange={setShowAll} />
			</View>
			<PagedCards
				list={list}
				keyOf={(r) => r.payment_id}
				emptyTitle="Sin devoluciones pendientes"
				emptyText="Las devoluciones a tarjeta son automáticas. Aquí aparecen las que fallan o siguen en espera."
				render={(r) => (
					<Card>
						<View style={styles.head}>
							<Text style={[styles.title, styles.flex, { color: colors.textPrimaryLight }]} numberOfLines={1}>
								{r.business_name ?? "Negocio"}
							</Text>
							<Badge label={REFUND_STATUS[r.status].label} tone={REFUND_STATUS[r.status].tone} />
						</View>
						<InfoLine label="Cliente" value={[r.client_name, r.client_phone].filter(Boolean).join(" · ") || "—"} />
						<InfoLine label="Monto" value={money(r.amount)} />
						<InfoLine label="Pago en Mercado Pago" value={r.payment_id} />
						<InfoLine label="Cobrado" value={fmtDateTime(r.created_at)} />
						<InfoLine label="Último movimiento" value={fmtDateTime(r.updated_at)} />
						{!!r.error && <Text style={[styles.note, { color: colors.textSecondaryLight }]}>{r.error}</Text>}
						{r.status !== "refunded" && (
							<ActionBar>
								<ActionButton label="Reintentar" icon="refresh-outline" tone="warning" filled disabled={busy} onPress={() => retry(r)} />
							</ActionBar>
						)}
					</Card>
				)}
			/>
		</>
	);
};

const CASH_KIND_LABEL: Record<CashReport["kind"], string> = {
	amount_differs: "El monto no coincide",
	no_cash: "No se entregó / no se recibió el efectivo",
	other: "Otro problema",
};

const CashReports = ({ onChanged }: { onChanged: () => void }) => {
	const { colors } = useTheme();
	const { busy, run } = useRunAction();
	const [resolving, setResolving] = useState<CashReport | null>(null);
	const [showAll, setShowAll] = useState(false);
	const list = usePagedList((offset) => listCashReports(showAll ? null : "open", offset), [showAll]);

	const fields: FormField[] = [
		{
			key: "decision",
			type: "choice",
			label: "Resolución",
			initial: "settled",
			options: [
				{ value: "settled", label: "El efectivo sí se entregó (cerrar la cuenta)" },
				{ value: "dismissed", label: "No procede (sigue pendiente de entregarse)" },
			],
		},
		{ key: "note", type: "multiline", label: "Nota de la resolución", required: true, maxLength: 200, hint: "Se les avisa al repartidor y al negocio y queda en el registro de actividad." },
	];

	const STATUS = {
		open: { label: "Abierto", tone: "warning" },
		settled: { label: "Cuenta cerrada", tone: "success" },
		dismissed: { label: "Reabierto", tone: "neutral" },
	} as const;

	return (
		<>
			<View style={styles.switchRow}>
				<Text style={{ color: colors.textPrimaryLight, fontSize: FontSize.md }}>Incluir ya resueltos</Text>
				<AppSwitch value={showAll} onValueChange={setShowAll} />
			</View>
			<PagedCards
				list={list}
				keyOf={(r) => r.report_id}
				emptyTitle={showAll ? "Aún no hay reportes" : "Sin reportes abiertos"}
				emptyText="Aquí llegan los problemas de dinero que reportan repartidores independientes y negocios al entregar el efectivo."
				render={(r) => (
					<Card>
						<View style={styles.head}>
							<Text style={[styles.title, styles.flex, { color: colors.textPrimaryLight }]} numberOfLines={1}>
								{r.business_name ?? "Negocio"}
							</Text>
							<Badge label={STATUS[r.status].label} tone={STATUS[r.status].tone} />
						</View>
						<Text style={[styles.reason, { color: colors.textPrimaryLight }]}>{CASH_KIND_LABEL[r.kind]}</Text>
						{!!r.note && <Text style={[styles.note, { color: colors.textSecondaryLight }]}>“{r.note}”</Text>}
						<InfoLine label="Reportó" value={r.reporter_role === "driver" ? "El repartidor" : "El negocio"} />
						<InfoLine label="Repartidor" value={r.driver_name ?? "—"} />
						<InfoLine label="Efectivo a entregar" value={money(r.cash_due)} />
						<InfoLine label="Total / tarifa del repartidor" value={`${money(r.total)} / ${money(r.driver_fee)}`} />
						<InfoLine label="Marcado como entregado" value={r.cash_handed_at ? fmtDateTime(r.cash_handed_at) : "No"} />
						{!!r.delivered_at && <InfoLine label="Pedido entregado" value={fmtDateTime(r.delivered_at)} />}
						<InfoLine label="Reportado" value={fmtDateTime(r.created_at)} />
						{r.status !== "open" && !!r.admin_note && (
							<Text style={[styles.note, { color: colors.textSecondaryLight }]}>Nota: {r.admin_note}</Text>
						)}
						<ActionBar>
							{r.status === "open" && <ActionButton label="Resolver" icon="hammer-outline" tone="warning" filled disabled={busy} onPress={() => setResolving(r)} />}
										</ActionBar>
					</Card>
				)}
			/>
			<FormModal
				visible={!!resolving}
				title="Resolver reporte de efectivo"
				message={resolving?.business_name ?? undefined}
				fields={fields}
				confirmText="Resolver"
				loading={busy}
				onClose={() => setResolving(null)}
				onSubmit={async (v: FormValues) => {
					if (!resolving) return;
					const ok = await run(() =>
						resolveCashReport({ id: resolving.report_id, settled: v.decision === "settled", note: String(v.note) }),
					);
					if (ok) {
						setResolving(null);
						list.reload();
						onChanged();
					}
				}}
			/>
		</>
	);
};

// ------------------------------------------------------------------ productos y negocios reportados

const ContentReports = ({ onChanged }: { onChanged: () => void }) => {
	const { colors } = useTheme();
	const navigation = useNavigation<any>();
	const { busy, confirm } = useRunAction();
	const list = usePagedList((offset) => listContentReports(offset), []);

	return (
		<PagedCards
			list={list}
			keyOf={(r) => `${r.business_id}-${r.product_id}`}
			emptyTitle="Sin contenido reportado"
			emptyText="Los productos y negocios que reporten los clientes aparecerán aquí."
			render={(r) => (
				<Card>
					<Text style={[styles.title, { color: colors.textPrimaryLight }]}>{r.product_name ?? "El negocio"}</Text>
					<InfoLine label="Negocio" value={r.business_name} />
					<InfoLine label="Motivo" value={r.reasons} />
					<InfoLine label="Reportes" value={String(r.reports)} />
					<InfoLine label="Reportado" value={fmtDateTime(r.created_at)} />
					<ActionBar>
						<ActionButton
							label="Revisar catálogo"
							icon="list-outline"
							filled
							onPress={() => navigation.navigate("BusinessCatalog", { id: r.business_id, search: r.product_name ?? "" })}
						/>
						<ActionButton label="Ver negocio" icon="storefront-outline" onPress={() => navigation.navigate("BusinessDetail", { id: r.business_id })} />
					</ActionBar>
					<ActionBar>
						<ActionButton
							label="Cerrar reporte"
							icon="close"
							tone="warning"
							disabled={busy}
							onPress={() =>
								confirm({
									title: "Cerrar reporte",
									message: "Sale de la cola. No cambia nada del negocio.",
									confirmText: "Cerrar",
									action: () => resolveContentReport(r.business_id, r.product_id),
									onDone: () => {
										list.reload();
										onChanged();
									},
								})
							}
						/>
					</ActionBar>
				</Card>
			)}
		/>
	);
};

// ------------------------------------------------------------------ reseñas reportadas

const ReviewReports = ({ onChanged }: { onChanged: () => void }) => {
	const { colors } = useTheme();
	const { busy, confirm } = useRunAction();
	const list = usePagedList((offset) => listReviewReports(offset), []);

	const resolve = (id: string, remove: boolean) =>
		confirm({
			title: remove ? "Quitar reseña" : "Descartar reporte",
			message: remove ? "El texto dejará de verse para todos. Las estrellas se conservan." : "La reseña seguirá visible para los demás.",
			confirmText: remove ? "Quitar" : "Descartar",
			intent: remove ? "error" : "primary",
			action: () => resolveReviewReport(id, remove),
			onDone: () => {
				list.reload();
				onChanged();
			},
		});

	return (
		<PagedCards
			list={list}
			keyOf={(r) => r.review_id}
			emptyTitle="Sin reseñas reportadas"
			emptyText="Las reseñas que reporten los usuarios aparecerán aquí. Revísalas en menos de 24 horas."
			render={(r) => (
				<Card>
					<Text style={[styles.title, { color: colors.textPrimaryLight }]}>{r.title || "Reseña"}</Text>
					<Text style={[styles.reason, { color: colors.textPrimaryLight }]}>“{r.comment ?? ""}”</Text>
					<InfoLine label="Autor" value={r.author_name ?? "—"} />
					<InfoLine label="Negocio" value={r.business_name ?? "—"} />
					<InfoLine label="Motivo" value={r.reasons} />
					<InfoLine label="Reportes" value={String(r.reports)} />
					<InfoLine label="Reportada" value={fmtDateTime(r.created_at)} />
					<ActionBar>
						<ActionButton label="Quitar" icon="trash-outline" tone="error" filled disabled={busy} onPress={() => resolve(r.review_id, true)} />
						<ActionButton label="Descartar" icon="close" tone="warning" disabled={busy} onPress={() => resolve(r.review_id, false)} />
					</ActionBar>
				</Card>
			)}
		/>
	);
};
