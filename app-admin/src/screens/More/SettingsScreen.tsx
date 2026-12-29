import { AppSwitch } from "@coco/shared/components/AppSwitch";
import React, { useState } from "react";
import { StyleSheet, View  } from "react-native";
import { Text } from "@coco/shared/components/Typography";
import { FontSize, FontWeight } from "@coco/shared/config/theme";
import { useTheme } from "@coco/shared/hooks/useTheme";
import { listSettings, setSetting, type PlatformSetting } from "@/api/admin";
import { useAdminData } from "@/hooks/useAdminData";
import { useRunAction } from "@/hooks/useRunAction";
import { Body, Card, Empty, ErrorState, ListSearch, Loading, matches, Row, SectionTitle, StackScreen } from "@/components/ui";
import { FormModal } from "@/components/FormModal";
import { SegmentedChoice } from "@coco/shared/components/SegmentedChoice";
import { money } from "@/utils/format";
import { SETTING_GROUPS } from "@/utils/labels";
import { countOf } from "@coco/shared/utils/plural";

/** Ajustes numéricos que se eligen entre opciones fijas en vez de escribirse. */
const CHOICES: Record<string, { value: string; label: string }[]> = {
	tracking_accuracy: [
		{ value: "1", label: "Baja" },
		{ value: "2", label: "Media" },
		{ value: "3", label: "Alta" },
	],
};

/** Muestra el valor con su unidad según el tipo y la clave. */
const formatValue = ({ key, kind, value }: PlatformSetting) => {
	if (kind === "money") return money(value);
	if (kind === "percent") return `${value} %`;
	if (key.endsWith("_seconds")) return `${value} s`;
	if (key.includes("_minutes")) return `${value} min`;
	if (key.includes("_days")) return countOf(value, "día");
	if (key.endsWith("_hours")) return `${value} h`;
	if (key.endsWith("_km")) return `${value} km`;
	return String(value);
};

export const SettingsScreen = ({ navigation }: any) => {
	const { colors } = useTheme();
	const { busy, run } = useRunAction();
	const [editing, setEditing] = useState<PlatformSetting | null>(null);
	const { data, loading, error, refreshing, refresh, reload } = useAdminData(listSettings, []);
	const [query, setQuery] = useState("");

	const save = async (key: string, value: number) => {
		const ok = await run(() => setSetting(key, value));
		if (ok) {
			setEditing(null);
			reload();
		}
	};

	const groups = (() => {
		// «Adeudo con tarjeta» se cambia en Cobranza.
		const rest = (data ?? []).filter((s) => s.key !== "billing_card");
		const out: { title: string; items: PlatformSetting[] }[] = [];
		for (const g of SETTING_GROUPS) {
			const items = rest.filter((s) => s.key.startsWith(g.prefix));
			if (items.length) out.push({ title: g.title, items });
			items.forEach((s) => rest.splice(rest.indexOf(s), 1));
		}
		if (rest.length) out.push({ title: "General", items: rest });
		return out
			.map((g) => ({ ...g, items: g.items.filter((s) => matches(query, g.title, s.label, s.key, s.description)) }))
			.filter((g) => g.items.length);
	})();

	return (
		<StackScreen title="Ajustes de la plataforma" onBack={navigation.goBack}>
			{loading ? (
				<Loading />
			) : error || !data ? (
				<ErrorState message={error ?? ""} onRetry={reload} />
			) : (
				<>
				<ListSearch value={query} onChange={setQuery} placeholder="Buscar ajuste" />
				<Body refreshing={refreshing} onRefresh={refresh}>
					<Text style={[styles.intro, { color: colors.textSecondaryLight }]}>
						Estos valores los usan las tres apps al instante. Cada cambio queda en el registro de actividad.
					</Text>
					{groups.length === 0 && <Empty icon="search-outline" title="Sin coincidencias" />}
					{groups.map((g) => (
						<React.Fragment key={g.title}>
							<SectionTitle>{g.title}</SectionTitle>
							<Card style={styles.flush}>
								{g.items.map((s, i) => (
									<React.Fragment key={s.key}>
									<Row
										last={i === g.items.length - 1 || !!CHOICES[s.key]}
										title={s.label}
										subtitle={s.key}
										meta={s.description}
										onPress={s.kind === "bool" || CHOICES[s.key] ? undefined : () => setEditing(s)}
										right={
											CHOICES[s.key] ? undefined : s.kind === "bool" ? (
												<AppSwitch
													accessibilityLabel={s.label}
													value={s.value === 1}
													disabled={busy}
													onValueChange={(on) => save(s.key, on ? 1 : 0)}
												/>
											) : (
												<Text style={[styles.value, { color: colors.textPrimaryLight }]}>{formatValue(s)}</Text>
											)
										}
									/>
									{CHOICES[s.key] && (
										<View style={styles.choice}>
											<SegmentedChoice
												value={String(s.value)}
												options={CHOICES[s.key]}
												disabled={busy}
												onChange={(v) => Number(v) !== s.value && save(s.key, Number(v))}
											/>
										</View>
									)}
									</React.Fragment>
								))}
							</Card>
						</React.Fragment>
					))}
				</Body>
				</>
			)}

			<FormModal
				visible={!!editing}
				title={editing?.label ?? "Editar ajuste"}
				message={editing?.description}
				confirmText="Guardar"
				loading={busy}
				fields={
					editing
						? [{
								key: "value",
								type: "number",
								label: editing.key,
								initial: String(editing.value),
								required: true,
								min: editing.min_value,
								max: editing.max_value,
								decimals: editing.kind === "int" ? 0 : 2,
								hint: `Entre ${editing.min_value} y ${editing.max_value}${editing.kind === "int" ? ", sin decimales" : ""}.`,
							}]
						: []
				}
				onClose={() => setEditing(null)}
				onSubmit={(v) => editing && save(editing.key, Number(v.value))}
			/>
		</StackScreen>
	);
};

const styles = StyleSheet.create({
	intro: { fontSize: FontSize.md },
	flush: { paddingVertical: 0, gap: 0 },
	choice: { paddingBottom: 12 },
	value: { fontSize: FontSize.lg, fontWeight: FontWeight.bold },
});
