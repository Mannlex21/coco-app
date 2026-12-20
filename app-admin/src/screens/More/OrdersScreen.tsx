import React, { useState } from "react";
import { StyleSheet, View } from "react-native";
import { Text } from "@coco/shared/components/Typography";
import { FontSize, FontWeight } from "@coco/shared/config/theme";
import { useTheme } from "@coco/shared/hooks/useTheme";
import { listOrders, type AdminOrder } from "@/api/admin";
import { useDebounced, usePagedList } from "@/hooks/useAdminData";
import { SearchList } from "@/components/SearchList";
import { Badge, FilterTabs, InfoLine, Row, StackScreen } from "@/components/ui";
import { FormModal } from "@/components/FormModal";
import { fmtDateTime, money } from "@/utils/format";
import { FULFILLMENT, ORDER_STATUS } from "@/utils/labels";

const FILTERS: { value: string | null; label: string }[] = [
	{ value: "active", label: "En curso" },
	{ value: null, label: "Todos" },
	{ value: "pending", label: "Pendientes" },
	{ value: "delivered", label: "Entregados" },
	{ value: "cancelled", label: "Cancelados" },
];

export const OrdersScreen = ({ navigation, route }: any) => {
	const { colors } = useTheme();
	const [search, setSearch] = useState("");
	const [status, setStatus] = useState<string | null>(route.params && "status" in route.params ? route.params.status : "active");
	const [selected, setSelected] = useState<AdminOrder | null>(null);
	const q = useDebounced(search);
	const list = usePagedList((offset) => listOrders({ status, search: q, offset }), [status, q]);

	const kindLabel = (o: AdminOrder) => (o.kind === "errand" ? "Mandado" : (FULFILLMENT[o.fulfillment] ?? o.fulfillment));

	return (
		<StackScreen title="Pedidos" onBack={navigation.goBack}>
			<SearchList
				list={list}
				search={search}
				onSearch={setSearch}
				placeholder="Buscar por negocio, cliente o folio"
				keyOf={(o) => o.id}
				emptyTitle="Sin pedidos"
				emptyText="No hay pedidos con este filtro."
				bottomSpace={24}
				header={<FilterTabs value={status} onChange={setStatus} options={FILTERS} />}
				renderRow={(o) => (
					<Row
						last
						title={o.business_name ?? "Mandado"}
						subtitle={`${o.client_name ?? "Cliente"} · ${kindLabel(o)} · ${fmtDateTime(o.created_at)}`}
						onPress={() => setSelected(o)}
						meta={
							<View style={styles.badges}>
								<Badge label={ORDER_STATUS[o.status]?.label ?? o.status} tone={ORDER_STATUS[o.status]?.tone} />
								{o.needs_review && <Badge label="Revisar entrega" tone="warning" />}
							</View>
						}
						right={<Text style={[styles.total, { color: colors.textPrimaryLight }]}>{money(o.total)}</Text>}
					/>
				)}
			/>
			<OrderSheet order={selected} kindLabel={selected ? kindLabel(selected) : ""} onClose={() => setSelected(null)} />
		</StackScreen>
	);
};

/** Regla de contracargos (términos, «Contracargos»). */
const chargebackOwner = (o: AdminOrder) => {
	if (o.own_driver) return "Negocio";
	if (o.pin_required && !o.pin_released) return "Coco";
	// Sin PIN: decide la ubicación del repartidor.
	return o.review_distance_m !== null && !o.needs_review ? "Negocio" : "Repartidor (revísalo)";
};

/** Resumen del pedido en una hoja (solo lectura). */
const OrderSheet = ({ order, kindLabel, onClose }: { order: AdminOrder | null; kindLabel: string; onClose: () => void }) => {
	const { colors } = useTheme();
	return (
		<FormModal
			visible={!!order}
			title={order?.business_name ?? "Pedido"}
			message={order ? `Folio ${order.id.slice(0, 8).toUpperCase()}` : undefined}
			fields={[]}
			confirmText="Cerrar"
			hideCancel
			onClose={onClose}
			onSubmit={onClose}
		>
			{order && (
				<View style={styles.sheetLines}>
					<InfoLine label="Estado" value={ORDER_STATUS[order.status]?.label ?? order.status} strong />
					<InfoLine label="Tipo" value={kindLabel} />
					<InfoLine label="Cliente" value={order.client_name ?? "—"} />
					<InfoLine label="Repartidor" value={order.driver_name ?? "Sin asignar"} />
					<InfoLine label="Total" value={money(order.total)} strong />
					<InfoLine label="Comisión" value={money(order.platform_fee)} />
					<InfoLine label="Pago" value={order.payment_status === "paid" ? "Pagado" : "Pendiente"} />
					<InfoLine label="Creado" value={fmtDateTime(order.created_at)} />
					{order.status === "delivered" && order.fulfillment === "delivery" && (
						<>
							{order.pin_required && <InfoLine label="PIN" value={order.pin_released ? "Liberado por el negocio" : "Confirmado"} />}
							<InfoLine
								label="Ubicación al entregar"
								value={order.review_distance_m === null ? "Sin dato" : `A ${order.review_distance_m} m del punto`}
								strong={order.needs_review}
							/>
							{order.payment_method === "card" && order.kind !== "errand" && (
								<InfoLine label="Si hay contracargo" value={chargebackOwner(order)} strong />
							)}
						</>
					)}
					<Text style={[styles.sheetHint, { color: colors.textSecondaryLight }]}>
						Esta vista es de consulta: los pedidos los gestionan negocio, cliente y repartidor.
					</Text>
				</View>
			)}
		</FormModal>
	);
};

const styles = StyleSheet.create({
	total: { fontSize: FontSize.md, fontWeight: FontWeight.bold },
	sheetLines: { gap: 8 },
	badges: { flexDirection: "row", flexWrap: "wrap", gap: 6 },
	sheetHint: { fontSize: FontSize.sm },
});
