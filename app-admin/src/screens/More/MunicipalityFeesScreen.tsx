import React, { useState } from "react";
import { StyleSheet } from "react-native";
import { Text } from "@coco/shared/components/Typography";
import { splitZoneKey } from "@coco/shared/utils/address";
import { FontSize, FontWeight } from "@coco/shared/config/theme";
import { useTheme } from "@coco/shared/hooks/useTheme";
import { listMunicipalityFees, setMunicipalityFee, MUNICIPALITY_FEE_MAX, type MunicipalityFee } from "@/api/admin";
import { useAdminData } from "@/hooks/useAdminData";
import { useRunAction } from "@/hooks/useRunAction";
import { Badge, Body, Card, Empty, ErrorState, Loading, Row, SectionTitle, StackScreen } from "@/components/ui";
import { FormModal } from "@/components/FormModal";
import { money, parseAmount } from "@/utils/format";

/** "Tuxpan (Nayarit)" para una zona base o "Coamiles, Tuxpan (Nayarit)" para una localidad foránea. */
const label = (key: string) => {
	const { state, municipality, zone } = splitZoneKey(key);
	return `${zone ? `${zone}, ` : ""}${municipality} (${state})`;
};

/** Recargo por pareja de zonas (simétrico) que se suma a la tarifa de envío con repartidor de la plataforma. */
export const MunicipalityFeesScreen = ({ navigation }: any) => {
	const { colors } = useTheme();
	const { busy, run } = useRunAction();
	const [editing, setEditing] = useState<MunicipalityFee | null>(null);
	const { data, loading, error, refreshing, refresh, reload } = useAdminData(listMunicipalityFees, []);

	const missing = (data ?? []).filter((f) => f.amount == null);
	const set = (data ?? []).filter((f) => f.amount != null);

	const save = async (amount: number | null) => {
		if (!editing) return;
		const ok = await run(() => setMunicipalityFee(editing.municipality_a, editing.municipality_b, amount));
		if (ok) {
			setEditing(null);
			reload();
		}
	};

	const section = (title: string, items: MunicipalityFee[]) =>
		items.length > 0 && (
			<>
				<SectionTitle>{title}</SectionTitle>
				<Card style={styles.flush}>
					{items.map((f, i) => (
						<Row
							key={`${f.municipality_a}|${f.municipality_b}`}
							last={i === items.length - 1}
							title={`${label(f.municipality_a)} ↔ ${label(f.municipality_b)}`}
							meta={f.amount == null && f.needed ? <Badge label="Hay negocios que la necesitan" tone="warning" /> : undefined}
							onPress={() => setEditing(f)}
							right={
								<Text style={[styles.value, { color: f.amount == null ? colors.textSecondaryLight : colors.textPrimaryLight }]}>
									{f.amount == null ? "Sin tarifa" : money(f.amount)}
								</Text>
							}
						/>
					))}
				</Card>
			</>
		);

	return (
		<StackScreen title="Tarifas entre zonas" onBack={navigation.goBack}>
			{loading ? (
				<Loading />
			) : error || !data ? (
				<ErrorState message={error ?? ""} onRetry={reload} />
			) : (
				<Body refreshing={refreshing} onRefresh={refresh}>
					<Text style={[styles.intro, { color: colors.textSecondaryLight }]}>
						Recargo que se suma a la tarifa de envío cuando un repartidor de la plataforma lleva un pedido de una zona a
						otra (vale igual en ambos sentidos). Una zona es un municipio con su ciudad y colonias, o una localidad lejos de
						la ciudad (ej. Coamiles, en Tuxpan). En la misma zona no hay recargo. Sin tarifa, los clientes no pueden pedir
						a domicilio entre esas zonas. Cada cambio queda en el registro de actividad.
					</Text>
					{data.length === 0 ? (
						<Empty icon="map-outline" title="Aún no hay parejas" text="Aparecen cuando negocios o repartidores atienden más de una zona." />
					) : (
						<>
							{section("Sin tarifa", missing)}
							{section("Con tarifa", set)}
						</>
					)}
				</Body>
			)}

			<FormModal
				visible={!!editing}
				title="Recargo entre zonas"
				message={editing ? `${label(editing.municipality_a)} ↔ ${label(editing.municipality_b)}` : undefined}
				confirmText="Guardar"
				loading={busy}
				fields={[
					{
						key: "amount",
						type: "number",
						label: "Recargo (MXN)",
						initial: editing?.amount != null ? String(editing.amount) : "",
						hint: `Entre $0 y ${money(MUNICIPALITY_FEE_MAX)}. Déjalo vacío para quitar la tarifa (bloquea el envío entre estas zonas).`,
					},
				]}
				onClose={() => setEditing(null)}
				onSubmit={(v) => {
					const raw = String(v.amount ?? "").trim();
					if (raw === "") return save(null);
					const amount = parseAmount(raw);
					if (Number.isNaN(amount) || amount < 0 || amount > MUNICIPALITY_FEE_MAX) {
						return run(async () => {
							throw new Error(`Escribe un monto entre $0 y ${money(MUNICIPALITY_FEE_MAX)}.`);
						});
					}
					return save(amount);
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
