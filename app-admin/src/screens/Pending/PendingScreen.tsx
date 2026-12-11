import React, { useEffect, useState } from "react";
import { FlatList, RefreshControl, StyleSheet, Switch, View } from "react-native";
import { useNavigation, useRoute } from "@react-navigation/native";
import { Text } from "@coco/shared/components/Typography";
import { FontSize, Spacing } from "@coco/shared/config/theme";
import { useTheme } from "@coco/shared/hooks/useTheme";
import {
	getDashboard,
	listBusinesses,
	listClientReports,
	listReports,
	resolveClientReport,
	resolveReport,
	setBusinessStatus,
	type AdminBusiness,
	type ClientReport,
	type ServiceReport,
} from "@/api/admin";
import { useAdminData, usePagedList } from "@/hooks/useAdminData";
import { useRunAction } from "@/hooks/useRunAction";
import { ActionBar, ActionButton, Badge, Card, Empty, ErrorState, FilterTabs, InfoLine, Loading, TabScreen } from "@/components/ui";
import { useTabBarClearance } from "@coco/shared/hooks/useTabBarClearance";
import { FormModal, type FormField, type FormValues } from "@/components/FormModal";
import { ReceiptThumb } from "@/components/ReceiptViewer";
import { fmtDate, fmtDateTime, money, parseAmount } from "@/utils/format";

type Section = "businesses" | "reports" | "noshows" | "history";

export const PendingScreen = () => {
	const route = useRoute<any>();
	const [section, setSection] = useState<Section>("businesses");
	// Los accesos del Resumen abren directo la sección que corresponde.
	useEffect(() => {
		if (route.params?.section) setSection(route.params.section);
	}, [route.params?.section, route.params?.nonce]);
	const { data: counts, reload } = useAdminData(getDashboard, []);

	return (
		<TabScreen title="Pendientes">
			<FilterTabs<Section>
				value={section}
				onChange={setSection}
				options={[
					{ value: "businesses", label: "Negocios", count: counts?.businesses_pending },
					{ value: "reports", label: "Reembolsos", count: counts?.reports_open },
					{ value: "noshows", label: "Inasistencias", count: counts?.client_reports_open },
					{ value: "history", label: "Historial" },
				]}
			/>
			{section === "businesses" && <PendingBusinesses onChanged={reload} />}
			{(section === "reports" || section === "history") && <Reports openOnly={section === "reports"} onChanged={reload} />}
			{section === "noshows" && <ClientReports onChanged={reload} />}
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
	if (list.loading) return <Loading />;
	if (list.error && list.items.length === 0) return <ErrorState message={list.error} onRetry={list.reload} />;
	return (
		<FlatList
			data={list.items}
			keyExtractor={keyOf}
			renderItem={({ item }) => render(item)}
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
		{ key: "sanction", type: "number", label: "Sanción al negocio (MXN)", initial: "0", hint: "Se suma a su adeudo. Solo si el reporte procede." },
		{ key: "suspend", type: "switch", label: "Suspender el negocio", initial: false },
		{ key: "note", type: "multiline", label: "Nota de la resolución", required: true, hint: "Queda en el registro de actividad." },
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
		{ key: "note", type: "multiline", label: "Nota de la resolución", required: true, hint: "Queda en el registro de actividad." },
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
				<Switch
					value={showAll}
					onValueChange={setShowAll}
					trackColor={{ true: colors.textPrimaryLight }}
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
	gap: { height: Spacing.md },
	flex: { flex: 1 },
	head: { flexDirection: "row", alignItems: "center", gap: Spacing.sm },
	title: { fontSize: FontSize.lg, fontWeight: "700" },
	reason: { fontSize: FontSize.md, fontStyle: "italic" },
	note: { fontSize: FontSize.md },
});
