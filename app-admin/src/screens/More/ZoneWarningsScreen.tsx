import React, { useState } from "react";
import { StyleSheet } from "react-native";
import { Text } from "@coco/shared/components/Typography";
import { FontSize, FontWeight } from "@coco/shared/config/theme";
import { usePlatformSettings } from "@coco/shared/hooks/supabase/usePlatformSettings";
import { useTheme } from "@coco/shared/hooks/useTheme";
import { listZoneWarnings, setZoneWarning, type ZoneWarning } from "@/api/admin";
import { useAdminData } from "@/hooks/useAdminData";
import { useRunAction } from "@/hooks/useRunAction";
import { Body, Card, Empty, ErrorState, Loading, Row, StackScreen } from "@/components/ui";
import { FormModal } from "@/components/FormModal";
import { zoneLabel } from "@/utils/format";

/** Distancia del aviso de zona lejana según la zona desde la que se mide; sin valor propio se usa la general. */
export const ZoneWarningsScreen = ({ navigation }: any) => {
	const { colors } = useTheme();
	const { busy, run } = useRunAction();
	const [editing, setEditing] = useState<ZoneWarning | null>(null);
	const general = usePlatformSettings("zone_")?.zone_warn_km;
	const { data, loading, error, refreshing, refresh, reload } = useAdminData(listZoneWarnings, []);

	const distance = (km: number) => (km === 0 ? "Sin aviso" : `${km} km`);
	const summary = (z: ZoneWarning) => {
		if (z.warn_km != null) return distance(z.warn_km);
		return general == null ? "General" : `${distance(general)} (general)`;
	};

	return (
		<StackScreen title="Aviso de zona lejana" onBack={navigation.goBack}>
			{loading ? (
				<Loading />
			) : error || !data ? (
				<ErrorState message={error ?? ""} onRetry={reload} />
			) : (
				<Body refreshing={refreshing} onRefresh={refresh}>
					<Text style={[styles.intro, { color: colors.textSecondaryLight }]}>
						Al agregar una zona más lejos que esta distancia, se avisa al negocio o repartidor de lo que cuesta cancelar.
						Se mide desde la zona del negocio o de la dirección del repartidor. La distancia general está en Ajustes de la
						plataforma.
					</Text>
					{data.length === 0 ? (
						<Empty icon="map-outline" title="Aún no hay zonas" text="Aparecen cuando hay negocios o repartidores registrados." />
					) : (
						<Card style={styles.flush}>
							{data.map((z, i) => (
								<Row
									key={z.zone_key}
									last={i === data.length - 1}
									title={zoneLabel(z.zone_key)}
									onPress={() => setEditing(z)}
									right={
										<Text style={[styles.value, { color: z.warn_km == null ? colors.textSecondaryLight : colors.textPrimaryLight }]}>
											{summary(z)}
										</Text>
									}
								/>
							))}
						</Card>
					)}
				</Body>
			)}

			<FormModal
				visible={!!editing}
				title="Distancia de aviso"
				message={editing ? zoneLabel(editing.zone_key) : undefined}
				confirmText="Guardar"
				loading={busy}
				fields={[
					{
						key: "km",
						type: "number",
						decimals: 0,
						max: 500,
						label: "Kilómetros",
						initial: editing?.warn_km != null ? String(editing.warn_km) : "",
						hint: "Vacío: usa la distancia general. 0: sin aviso en esta zona.",
					},
				]}
				onClose={() => setEditing(null)}
				onSubmit={async (v) => {
					if (!editing) return;
					const km = v.km === "" ? null : Number(v.km);
					if (await run(() => setZoneWarning(editing.zone_key, km))) {
						setEditing(null);
						reload();
					}
				}}
			/>
		</StackScreen>
	);
};

const styles = StyleSheet.create({
	intro: { fontSize: FontSize.md },
	flush: { paddingVertical: 0, gap: 0 },
	value: { fontSize: FontSize.lg, fontWeight: FontWeight.bold },
});
