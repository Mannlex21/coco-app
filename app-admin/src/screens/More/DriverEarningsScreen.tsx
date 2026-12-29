import React, { useState } from "react";
import { StyleSheet } from "react-native";
import { Text } from "@coco/shared/components/Typography";
import { FontSize, FontWeight, Spacing } from "@coco/shared/config/theme";
import { useTheme } from "@coco/shared/hooks/useTheme";
import { usePlatformSettings } from "@coco/shared/hooks/supabase/usePlatformSettings";
import { countOf } from "@coco/shared/utils/plural";
import { getDriverEarnings } from "@/api/admin";
import { useAdminData } from "@/hooks/useAdminData";
import { Body, Card, ErrorState, ListSearch, Loading, matches, Row, StackScreen } from "@/components/ui";
import { money } from "@/utils/format";

/** Lo que cada repartidor independiente lleva ganado en el mes (antes de sus gastos). */
export const DriverEarningsScreen = ({ navigation }: any) => {
	const { colors } = useTheme();
	const alert = usePlatformSettings("driver_earnings_")?.driver_earnings_alert ?? 0;
	const { data, loading, error, refreshing, refresh, reload } = useAdminData(getDriverEarnings, []);
	const [query, setQuery] = useState("");
	const found = (data ?? []).filter((d) => matches(query, d.name));

	return (
		<StackScreen title="Ganancias de repartidores" onBack={navigation.goBack}>
			{loading ? (
				<Loading />
			) : error || !data ? (
				<ErrorState message={error ?? ""} onRetry={reload} />
			) : (
				<>
				<ListSearch value={query} onChange={setQuery} placeholder="Buscar repartidor" count={data.length} />
				<Body refreshing={refreshing} onRefresh={refresh}>
					<Text style={[styles.hint, { color: colors.textSecondaryLight }]}>
						Lo ganado este mes como independiente, antes de gasolina y otros gastos.
						{alert > 0 ? ` En rojo desde ${money(alert)}; cámbialo en Ajustes de la plataforma.` : ""}
					</Text>
					<Card style={styles.flush}>
						{data.length === 0 ? (
							<Text style={[styles.empty, { color: colors.textSecondaryLight }]}>Nadie ha hecho entregas este mes.</Text>
						) : found.length === 0 ? (
							<Text style={[styles.empty, { color: colors.textSecondaryLight }]}>Sin coincidencias.</Text>
						) : (
							found.map((d, i) => (
								<Row
									key={d.driver_id}
									last={i === found.length - 1}
									title={d.name}
									subtitle={countOf(d.deliveries, "entrega")}
									onPress={() => navigation.navigate("UserDetail", { id: d.driver_id })}
									right={
										<Text style={[styles.amount, { color: alert > 0 && d.earned >= alert ? colors.error : colors.textPrimaryLight }]}>
											{money(d.earned)}
										</Text>
									}
								/>
							))
						)}
					</Card>
				</Body>
				</>
			)}
		</StackScreen>
	);
};

const styles = StyleSheet.create({
	flush: { paddingVertical: 0, gap: 0 },
	hint: { fontSize: FontSize.sm },
	empty: { fontSize: FontSize.md, paddingVertical: Spacing.md },
	amount: { fontSize: FontSize.md, fontWeight: FontWeight.bold },
});
