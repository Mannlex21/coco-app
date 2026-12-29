import React, { useState } from "react";
import { FlatList, RefreshControl, StyleSheet, View } from "react-native";
import { Text } from "@coco/shared/components/Typography";
import { FontSize, FontWeight, Spacing } from "@coco/shared/config/theme";
import { useTheme } from "@coco/shared/hooks/useTheme";
import { useDialog } from "@coco/shared/providers";
import { friendlyMessage } from "@coco/shared/utils/friendlyError";
import { listCardPayments, listChargebacks, resolveChargeback, type CardPayment, type Chargeback } from "@/api/admin";
import { useAdminData, useDebounced, usePagedList } from "@/hooks/useAdminData";
import { ActionBar, ActionButton, Badge, Card, Empty, ErrorState, InfoLine, ListSearch, Loading, StackScreen } from "@/components/ui";
import { fmtDateTime, money } from "@/utils/format";

const STATUS = {
	approved: { label: "Cobrado", tone: "success" },
	refund_pending: { label: "Devolución en espera", tone: "neutral" },
	refunded: { label: "Devuelto", tone: "neutral" },
	refund_failed: { label: "Devolución fallida", tone: "warning" },
} as const;

/** Lo que queda para Coco: lo cobrado menos Mercado Pago, el repartidor y el negocio (que ya trae la cuota descontada). */
const cocoShare = (p: CardPayment) =>
	p.amount - p.mp_fee - (p.driver_credit ?? 0) - ((p.business_credit ?? 0) - p.platform_fee);

const DISPUTE_STATUS = {
	open: { label: "En disputa", tone: "warning" },
	review: { label: "Por decidir", tone: "warning" },
	won: { label: "Ganado", tone: "success" },
	coco: { label: "Lo asume Coco", tone: "neutral" },
	business: { label: "Cobrado al negocio", tone: "neutral" },
	driver: { label: "Cobrado al repartidor", tone: "neutral" },
} as const;

const PARTY = { coco: "Coco", business: "Negocio", driver: "Repartidor", review: "Revísalo" } as const;

type Choice = Parameters<typeof resolveChargeback>[1];

const CHOICES: Record<Choice, { title: string; message: string }> = {
	won: { title: "Contracargo ganado", message: "Mercado Pago te dejó el dinero: no se le cobra a nadie." },
	lost: { title: "Contracargo perdido", message: "Solo si Mercado Pago ya te descontó el dinero. Se aplica la regla de los términos." },
	coco: { title: "Lo asume Coco", message: "No se le cobra al negocio ni al repartidor." },
	business: { title: "Cobrar al negocio", message: "Se carga a su cuenta lo que se le abonó. Solo si Mercado Pago ya te descontó el dinero." },
	driver: { title: "Cobrar al repartidor", message: "Se carga a su cuenta todo lo abonado por el pedido. Solo si Mercado Pago ya te descontó el dinero." },
};

const DisputeCard = ({ item: c, onChoose }: { item: Chargeback; onChoose: (who: Choice) => void }) => {
	const { colors } = useTheme();
	return (
		<Card>
			<View style={styles.head}>
				<Text style={[styles.title, { color: colors.textPrimaryLight }]} numberOfLines={1}>
					Contracargo · {c.business_name ?? "Mandado"}
				</Text>
				<Badge label={DISPUTE_STATUS[c.status].label} tone={DISPUTE_STATUS[c.status].tone} />
			</View>
			<Text style={[styles.meta, { color: colors.textSecondaryLight }]}>
				{c.driver_name ?? "Sin repartidor"} · {fmtDateTime(c.created_at)} · Folio {c.order_id.slice(0, 8).toUpperCase()}
			</Text>
			<InfoLine label="Pago del cliente" value={money(c.amount)} strong />
			{c.status === "open" || c.status === "review" ? (
				<InfoLine label="Según los términos" value={PARTY[c.suggested]} />
			) : (
				<InfoLine label="Cargado" value={money(c.charged)} />
			)}
			{c.status === "open" && (
				<ActionBar>
					<ActionButton label="La gané" tone="success" onPress={() => onChoose("won")} />
					<ActionButton label="La perdí" onPress={() => onChoose("lost")} />
				</ActionBar>
			)}
			{c.status === "review" && (
				<ActionBar>
					<ActionButton label="Coco" onPress={() => onChoose("coco")} />
					<ActionButton label="Negocio" onPress={() => onChoose("business")} />
					<ActionButton label="Repartidor" onPress={() => onChoose("driver")} />
				</ActionBar>
			)}
		</Card>
	);
};

export const CardPaymentsScreen = ({ navigation }: any) => {
	const { colors } = useTheme();
	const [search, setSearch] = useState("");
	const q = useDebounced(search.trim());
	const list = usePagedList((offset) => listCardPayments(offset, q), [q]);
	const { showDialog } = useDialog();
	const disputes = useAdminData(listChargebacks, []);

	const choose = (paymentId: string, who: Choice) =>
		showDialog({
			...CHOICES[who],
			type: "options",
			confirmText: "Confirmar",
			cancelText: "Cancelar",
			intent: "warning",
			onConfirm: async () => {
				try {
					await resolveChargeback(paymentId, who);
				} catch (e) {
					showDialog({ title: "No se pudo completar", message: friendlyMessage(e instanceof Error ? e.message : ""), intent: "error" });
				}
				disputes.reload();
				list.refresh();
			},
		});

	return (
		<StackScreen title="Pagos con tarjeta" onBack={navigation.goBack}>
			<ListSearch value={search} onChange={setSearch} placeholder="Buscar por negocio, cliente o folio" top />
			{list.loading ? (
				<Loading />
			) : list.error && list.items.length === 0 ? (
				<ErrorState message={list.error} onRetry={list.reload} />
			) : (
				<FlatList
					data={list.items}
					keyExtractor={(p) => p.payment_id}
					contentContainerStyle={styles.list}
					ListHeaderComponent={
						disputes.data?.length ? (
							<View style={styles.disputes}>
								{disputes.data.map((c) => (
									<DisputeCard key={c.payment_id} item={c} onChoose={(who) => choose(c.payment_id, who)} />
								))}
							</View>
						) : undefined
					}
					ListEmptyComponent={
						q ? (
							<Empty icon="search-outline" title="Sin coincidencias" />
						) : (
							<Empty icon="card-outline" title="Sin pagos" text="Aquí aparece cada cobro con tarjeta." />
						)
					}
					keyboardShouldPersistTaps="handled"
					onEndReached={list.loadMore}
					onEndReachedThreshold={0.4}
					refreshControl={
						<RefreshControl
							refreshing={list.refreshing}
							onRefresh={() => {
								list.refresh();
								disputes.reload();
							}}
							tintColor={colors.textSecondaryLight}
							colors={[colors.textSecondaryLight]}
						/>
					}
					renderItem={({ item: p }) => (
						<Card>
							<View style={styles.head}>
								<Text style={[styles.title, { color: colors.textPrimaryLight }]} numberOfLines={1}>
									{p.business_name ?? "Mandado"}
								</Text>
								<Badge label={STATUS[p.status].label} tone={STATUS[p.status].tone} />
							</View>
							<Text style={[styles.meta, { color: colors.textSecondaryLight }]}>
								{p.client_name ?? "Cliente"} · {fmtDateTime(p.created_at)} · Folio {p.order_id.slice(0, 8).toUpperCase()}
							</Text>
							<InfoLine label="Cobrado" value={money(p.amount)} strong />
							<InfoLine label="Comisión de Mercado Pago" value={money(p.mp_fee)} />
							{p.status === "approved" && (p.business_credit != null || p.driver_credit != null) ? (
								<>
									{p.business_credit != null && <InfoLine label="Abono al negocio" value={money(p.business_credit)} />}
									<InfoLine
										label={p.business_credit != null ? "Cuota que paga el negocio" : "Cuota que paga el repartidor"}
										value={money(p.platform_fee)}
									/>
									<InfoLine label="Abono al repartidor" value={money(p.driver_credit ?? 0)} />
									<InfoLine label="Queda para Coco" value={money(cocoShare(p))} strong />
								</>
							) : (
								p.status === "approved" && (
									<Text style={[styles.meta, { color: colors.textSecondaryLight }]}>
										Se reparte cuando el pedido se entregue.
									</Text>
								)
							)}
							<Text style={[styles.meta, { color: colors.textSecondaryLight }]} selectable>
								Pago en Mercado Pago: {p.payment_id}
							</Text>
						</Card>
					)}
				/>
			)}
		</StackScreen>
	);
};

const styles = StyleSheet.create({
	list: { padding: Spacing.md, gap: Spacing.sm },
	disputes: { gap: Spacing.sm },
	head: { flexDirection: "row", alignItems: "center", gap: Spacing.sm },
	title: { flex: 1, fontSize: FontSize.md, fontWeight: FontWeight.bold },
	meta: { fontSize: FontSize.sm },
});
