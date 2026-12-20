import React from "react";
import { FlatList, RefreshControl, StyleSheet, View } from "react-native";
import { Text } from "@coco/shared/components/Typography";
import { FontSize, FontWeight, Spacing } from "@coco/shared/config/theme";
import { useTheme } from "@coco/shared/hooks/useTheme";
import { listCardPayments, type CardPayment } from "@/api/admin";
import { usePagedList } from "@/hooks/useAdminData";
import { Badge, Card, Empty, ErrorState, InfoLine, Loading, StackScreen } from "@/components/ui";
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

export const CardPaymentsScreen = ({ navigation }: any) => {
	const { colors } = useTheme();
	const list = usePagedList((offset) => listCardPayments(offset), []);

	return (
		<StackScreen title="Pagos con tarjeta" onBack={navigation.goBack}>
			{list.loading ? (
				<Loading />
			) : list.error && list.items.length === 0 ? (
				<ErrorState message={list.error} onRetry={list.reload} />
			) : (
				<FlatList
					data={list.items}
					keyExtractor={(p) => p.payment_id}
					contentContainerStyle={styles.list}
					ListEmptyComponent={<Empty icon="card-outline" title="Sin pagos" text="Aquí aparece cada cobro con tarjeta." />}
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
	head: { flexDirection: "row", alignItems: "center", gap: Spacing.sm },
	title: { flex: 1, fontSize: FontSize.md, fontWeight: FontWeight.bold },
	meta: { fontSize: FontSize.sm },
});
