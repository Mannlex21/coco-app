import React, { useState } from "react";
import { FlatList, RefreshControl, StyleSheet } from "react-native";
import { Text } from "@coco/shared/components/Typography";
import { FontSize, Spacing } from "@coco/shared/config/theme";
import { useTheme } from "@coco/shared/hooks/useTheme";
import { listAudit, type AuditEntry } from "@/api/admin";
import { useDebounced, usePagedList } from "@/hooks/useAdminData";
import { Card, Empty, ErrorState, ListSearch, Loading, matches, StackScreen } from "@/components/ui";
import { fmtDateTime, money } from "@/utils/format";
import { AUDIT_ACTIONS } from "@/utils/labels";

/** Resume el detalle guardado en la bitácora en una línea legible. */
const summarize = (e: AuditEntry) => {
	const d = e.detail ?? {};
	const parts: string[] = [];
	if (typeof d.status === "string") parts.push(`estado: ${d.status}`);
	if (typeof d.amount === "number") parts.push(money(d.amount));
	if (e.action === "setting") parts.push(`${e.target_id}: ${d.from ?? "—"} → ${d.to}`);
	if (typeof d.sanction === "number" && d.sanction > 0) parts.push(`sanción ${money(d.sanction)}`);
	if (d.suspend === true) parts.push("negocio suspendido");
	if (typeof d.label === "string") parts.push(d.label);
	if (typeof d.title === "string") parts.push(d.title);
	if (typeof d.note === "string" && d.note) parts.push(`“${d.note}”`);
	return parts.join(" · ");
};

export const AuditScreen = ({ navigation }: any) => {
	const { colors } = useTheme();
	const [search, setSearch] = useState("");
	const q = useDebounced(search.trim());
	const list = usePagedList(
		(offset) => listAudit(offset, q, Object.keys(AUDIT_ACTIONS).filter((a) => matches(q, AUDIT_ACTIONS[a]))),
		[q],
	);

	return (
		<StackScreen title="Registro de actividad" onBack={navigation.goBack}>
			<ListSearch value={search} onChange={setSearch} placeholder="Buscar por acción, nombre o clave" top />
			{list.loading ? (
				<Loading />
			) : list.error && list.items.length === 0 ? (
				<ErrorState message={list.error} onRetry={list.reload} />
			) : (
				<FlatList
					data={list.items}
					keyExtractor={(e) => e.id}
					contentContainerStyle={styles.list}
					ListEmptyComponent={
						q ? (
							<Empty icon="search-outline" title="Sin coincidencias" />
						) : (
							<Empty icon="time-outline" title="Sin actividad" text="Cada cambio que hagas quedará registrado aquí." />
						)
					}
					keyboardShouldPersistTaps="handled"
					onEndReached={list.loadMore}
					onEndReachedThreshold={0.4}
					refreshControl={<RefreshControl refreshing={list.refreshing} onRefresh={list.refresh} tintColor={colors.textSecondaryLight} colors={[colors.textSecondaryLight]} />}
					renderItem={({ item }) => (
						<Card style={styles.item}>
							<Text style={[styles.action, { color: colors.textPrimaryLight }]}>{AUDIT_ACTIONS[item.action] ?? item.action}</Text>
							{!!summarize(item) && <Text style={[styles.detail, { color: colors.textSecondaryLight }]}>{summarize(item)}</Text>}
							<Text style={[styles.meta, { color: colors.textSecondaryLight }]}>
								{item.admin_name} · {fmtDateTime(item.created_at)}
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
	item: { gap: 2 },
	action: { fontSize: FontSize.md, fontWeight: "700" },
	detail: { fontSize: FontSize.md },
	meta: { fontSize: FontSize.sm },
});
