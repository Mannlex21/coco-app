import React, { useState } from "react";
import { StyleSheet } from "react-native";
import { Text } from "@coco/shared/components/Typography";
import { FontSize, FontWeight } from "@coco/shared/config/theme";
import { useTheme } from "@coco/shared/hooks/useTheme";
import { listSettings, setSetting, type PlatformSetting } from "@/api/admin";
import { useAdminData } from "@/hooks/useAdminData";
import { useRunAction } from "@/hooks/useRunAction";
import { Body, Card, ErrorState, Loading, Row, SectionTitle, StackScreen } from "@/components/ui";
import { FormModal } from "@/components/FormModal";
import { money, parseAmount } from "@/utils/format";
import { SETTING_GROUPS } from "@/utils/labels";
import { countOf } from "@coco/shared/utils/plural";

/** Muestra el valor con su unidad según el nombre de la clave. */
const formatValue = (key: string, value: number) => {
	if (key.endsWith("_percent")) return `${value} %`;
	if (key.endsWith("_seconds")) return `${value} s`;
	if (/_(minutes|minute|ttl)$/.test(key) || key.includes("_minutes")) return `${value} min`;
	if (key.endsWith("_days") || key.includes("_days")) return countOf(value, "día");
	if (key.endsWith("_hours")) return `${value} h`;
	if (/(fee|deposit|advance|commission|sanction)/.test(key)) return money(value);
	return String(value);
};

export const SettingsScreen = ({ navigation }: any) => {
	const { colors } = useTheme();
	const { busy, run } = useRunAction();
	const [editing, setEditing] = useState<PlatformSetting | null>(null);
	const { data, loading, error, refreshing, refresh, reload } = useAdminData(listSettings, []);

	const groups = (() => {
		const rest = [...(data ?? [])];
		const out: { title: string; items: PlatformSetting[] }[] = [];
		for (const g of SETTING_GROUPS) {
			const items = rest.filter((s) => s.key.startsWith(g.prefix));
			if (items.length) out.push({ title: g.title, items });
			items.forEach((s) => rest.splice(rest.indexOf(s), 1));
		}
		if (rest.length) out.push({ title: "General", items: rest });
		return out;
	})();

	return (
		<StackScreen title="Ajustes de la plataforma" onBack={navigation.goBack}>
			{loading ? (
				<Loading />
			) : error || !data ? (
				<ErrorState message={error ?? ""} onRetry={reload} />
			) : (
				<Body refreshing={refreshing} onRefresh={refresh}>
					<Text style={[styles.intro, { color: colors.textSecondaryLight }]}>
						Estos valores los usan las tres apps al instante. Cada cambio queda en el registro de actividad.
					</Text>
					{groups.map((g) => (
						<React.Fragment key={g.title}>
							<SectionTitle>{g.title}</SectionTitle>
							<Card style={styles.flush}>
								{g.items.map((s, i) => (
									<Row
										key={s.key}
										last={i === g.items.length - 1}
										title={s.description}
										subtitle={s.key}
										onPress={() => setEditing(s)}
										right={<Text style={[styles.value, { color: colors.textPrimaryLight }]}>{formatValue(s.key, s.value)}</Text>}
									/>
								))}
							</Card>
						</React.Fragment>
					))}
				</Body>
			)}

			<FormModal
				visible={!!editing}
				title="Editar ajuste"
				message={editing?.description}
				confirmText="Guardar"
				loading={busy}
				fields={[{ key: "value", type: "number", label: editing?.key ?? "Valor", initial: editing ? String(editing.value) : "", required: true, hint: editing?.key.endsWith("_percent") ? "Porcentaje entre 0 y 100." : "Número mayor o igual a 0." }]}
				onClose={() => setEditing(null)}
				onSubmit={async (v) => {
					if (!editing) return;
					const value = parseAmount(String(v.value));
					const max = editing.key.endsWith("_percent") ? 100 : Infinity;
					if (Number.isNaN(value) || value < 0 || value > max) {
						return run(async () => {
							throw new Error(max === 100 ? "Escribe un porcentaje entre 0 y 100." : "Escribe un número mayor o igual a 0.");
						});
					}
					const ok = await run(() => setSetting(editing.key, value));
					if (ok) {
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
