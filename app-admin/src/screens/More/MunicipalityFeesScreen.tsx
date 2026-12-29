import React, { useState } from "react";
import { StyleSheet } from "react-native";
import { Text } from "@coco/shared/components/Typography";
import { FontSize, FontWeight } from "@coco/shared/config/theme";
import { useTheme } from "@coco/shared/hooks/useTheme";
import { listMunicipalityFees, setMunicipalityFee, MUNICIPALITY_FEE_MAX, type MunicipalityFee, type MunicipalityFeeInput } from "@/api/admin";
import { useAdminData } from "@/hooks/useAdminData";
import { useRunAction } from "@/hooks/useRunAction";
import { Badge, Body, Card, Empty, ErrorState, ListSearch, Loading, matches, Row, SectionTitle, StackScreen } from "@/components/ui";
import { FormModal } from "@/components/FormModal";
import { money, parseAmount, zoneLabel } from "@/utils/format";

/** Resumen de la tarifa de una pareja: "$25 · 40 min", "10% ($15–$40) · 40 min" o "Sin tarifa". */
const summary = (f: MunicipalityFee) => {
	if (f.fee_kind == null) return "Sin tarifa";
	const fee = f.fee_kind === "fixed" ? money(f.fee_value ?? 0) : `${f.fee_value}% (${money(f.fee_min ?? 0)}–${money(f.fee_max ?? 0)})`;
	return `${fee} · ${f.delivery_minutes} min`;
};

/**
 * Tarifa por pareja de zonas (simétrica; la misma zona también cuenta): el envío que paga el cliente con la tarifa de
 * la app, el tiempo de entrega esperado y la gracia (%) que se le da al repartidor antes de que el negocio lo pueda reportar.
 */
export const MunicipalityFeesScreen = ({ navigation }: any) => {
	const { colors } = useTheme();
	const { busy, run } = useRunAction();
	const [editing, setEditing] = useState<MunicipalityFee | null>(null);
	const { data, loading, error, refreshing, refresh, reload } = useAdminData(listMunicipalityFees, []);

	const [query, setQuery] = useState("");

	const save = async (input: MunicipalityFeeInput | null) => {
		if (!editing) return;
		const ok = await run(() => setMunicipalityFee(editing.municipality_a, editing.municipality_b, input));
		if (ok) {
			setEditing(null);
			reload();
		}
	};

	const fail = (message: string) =>
		run(async () => {
			throw new Error(message);
		});

	const pairTitle = (f: MunicipalityFee) =>
		f.municipality_a === f.municipality_b ? `${zoneLabel(f.municipality_a)} (misma zona)` : `${zoneLabel(f.municipality_a)} ↔ ${zoneLabel(f.municipality_b)}`;

	const found = (data ?? []).filter((f) => matches(query, pairTitle(f)));
	const missing = found.filter((f) => f.fee_kind == null);
	const set = found.filter((f) => f.fee_kind != null);

	const section = (title: string, items: MunicipalityFee[]) =>
		items.length > 0 && (
			<>
				<SectionTitle>{title}</SectionTitle>
				<Card style={styles.flush}>
					{items.map((f, i) => (
						<Row
							key={`${f.municipality_a}|${f.municipality_b}`}
							last={i === items.length - 1}
							title={pairTitle(f)}
							meta={f.fee_kind == null && f.needed ? <Badge label="Hay negocios que la necesitan" tone="warning" /> : undefined}
							onPress={() => setEditing(f)}
							right={
								<Text style={[styles.value, { color: f.fee_kind == null ? colors.textSecondaryLight : colors.textPrimaryLight }]}>
									{summary(f)}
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
				<>
				<ListSearch value={query} onChange={setQuery} placeholder="Buscar zona" count={data.length} />
				<Body refreshing={refreshing} onRefresh={refresh}>
					<Text style={[styles.intro, { color: colors.textSecondaryLight }]}>
						Cada pareja de zonas (vale igual en ambos sentidos, y la misma zona también) fija el envío que paga el cliente con
						la tarifa de la app (un monto fijo o un porcentaje del pedido con mínimo y máximo), el tiempo de entrega esperado y
						la gracia: el negocio solo puede reportar al repartidor independiente cuando pasa ese tiempo más la gracia. Una zona
						es un municipio con su ciudad y colonias, o una localidad lejos de la ciudad (ej. Coamiles, en Tuxpan). Sin tarifa,
						los clientes no pueden pedir a domicilio ahí. Cada cambio queda en el registro de actividad.
					</Text>
					{data.length === 0 ? (
						<Empty icon="map-outline" title="Aún no hay parejas" text="Aparecen cuando negocios o repartidores atienden alguna zona." />
					) : (
						<>
							{found.length === 0 && <Empty icon="search-outline" title="Sin coincidencias" />}
							{section("Sin tarifa", missing)}
							{section("Con tarifa", set)}
						</>
					)}
				</Body>
				</>
			)}

			<FormModal
				visible={!!editing}
				title="Tarifa de la pareja"
				message={editing ? pairTitle(editing) : undefined}
				confirmText="Guardar"
				loading={busy}
				fields={[
					{
						key: "kind",
						type: "choice",
						label: "Envío",
						options: [
							{ value: "fixed", label: "Monto fijo" },
							{ value: "percent", label: "% del pedido" },
							{ value: "none", label: "Sin tarifa" },
						],
						initial: editing?.fee_kind ?? "fixed",
						hint: "Sin tarifa bloquea el envío a domicilio entre estas zonas.",
					},
					{
						key: "value",
						type: "number",
						max: MUNICIPALITY_FEE_MAX,
						label: "Monto (MXN) o porcentaje",
						initial: editing?.fee_value != null ? String(editing.fee_value) : "",
						hint: `Monto fijo: entre $0 y ${money(MUNICIPALITY_FEE_MAX)}. Porcentaje: entre 0 y 100.`,
					},
					{
						key: "min",
						type: "number",
						max: MUNICIPALITY_FEE_MAX,
						visibleIf: (v) => v.kind === "percent",
						label: "Mínimo (MXN, solo con %)",
						initial: editing?.fee_kind === "percent" && editing.fee_min != null ? String(editing.fee_min) : "",
					},
					{
						key: "max",
						type: "number",
						max: MUNICIPALITY_FEE_MAX,
						visibleIf: (v) => v.kind === "percent",
						label: "Máximo (MXN, solo con %)",
						initial: editing?.fee_kind === "percent" && editing.fee_max != null ? String(editing.fee_max) : "",
					},
					{
						key: "minutes",
						type: "number",
						decimals: 0,
						min: 5,
						max: 480,
						label: "Tiempo de entrega (min)",
						initial: String(editing?.delivery_minutes ?? 45),
						hint: "Desde que el repartidor recoge el pedido. Entre 5 y 480.",
					},
					{
						key: "grace",
						type: "number",
						decimals: 0,
						max: 200,
						label: "Gracia para reportar (%)",
						initial: String(editing?.grace_percent ?? 25),
						hint: "Sobre el tiempo de entrega. Con 40 min y 25 %, se puede reportar a los 50 min. Entre 0 y 200.",
					},
				]}
				onClose={() => setEditing(null)}
				onSubmit={(v) => {
					const kind = String(v.kind);
					if (kind === "none") return save(null);
					const value = parseAmount(String(v.value ?? ""));
					const minutes = parseAmount(String(v.minutes ?? ""));
					const grace = parseAmount(String(v.grace ?? ""));
					const max = kind === "percent" ? parseAmount(String(v.max ?? "")) : MUNICIPALITY_FEE_MAX;
					const min = kind === "percent" ? parseAmount(String(v.min ?? "")) : 0;
					const top = kind === "percent" ? 100 : MUNICIPALITY_FEE_MAX;
					if (Number.isNaN(value) || value < 0 || value > top) return fail(`Escribe ${kind === "percent" ? "un porcentaje entre 0 y 100" : `un monto entre $0 y ${money(MUNICIPALITY_FEE_MAX)}`}.`);
					if (kind === "percent" && (Number.isNaN(min) || Number.isNaN(max) || min < 0 || max > MUNICIPALITY_FEE_MAX || min > max))
						return fail(`El mínimo y el máximo deben estar entre $0 y ${money(MUNICIPALITY_FEE_MAX)}, con el mínimo menor al máximo.`);
					if (Number.isNaN(minutes) || !Number.isInteger(minutes) || minutes < 5 || minutes > 480) return fail("El tiempo de entrega debe ser de 5 a 480 minutos.");
					if (Number.isNaN(grace) || !Number.isInteger(grace) || grace < 0 || grace > 200) return fail("La gracia debe ser de 0 a 200 %.");
					return save({ kind: kind as "fixed" | "percent", value, min, max, minutes, grace });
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
