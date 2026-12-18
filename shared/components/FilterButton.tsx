import { useState } from "react";
import { ScrollView, StyleSheet, TouchableOpacity, View } from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { AnimatedModal } from "@coco/shared/components/AnimatedModal";
import { SheetActions } from "@coco/shared/components/SheetActions";
import { Text } from "@coco/shared/components/Typography";
import { VisualizationPicker } from "@coco/shared/components/VisualizationPicker";
import { BorderRadius, FontSize, FontWeight, Spacing } from "@coco/shared/config/theme";
import { useTheme } from "@coco/shared/hooks/useTheme";

export interface FilterGroup {
	key: string;
	title: string;
	options: { value: string; label: string }[];
	/** Para grupos que siempre tienen una opción elegida (p. ej. el orden): sin «Todos», y no cuenta como filtro mientras sea esta. */
	defaultValue?: string;
	/** Grupo «Lista / Cuadrícula» (valores `list` y `grid`): se muestra como selector a todo lo ancho, no como chips. */
	viewPicker?: boolean;
}

/** Elegido por grupo; sin clave (o `""`) = «Todos». */
export type FilterValues = Record<string, string>;

const valueOf = (g: FilterGroup, values: FilterValues) => values[g.key] ?? g.defaultValue ?? "";

/** Cuántos grupos tienen algo distinto de lo normal (con `groups`, los de valor por omisión cuentan solo si cambiaron). */
export const activeFilterCount = (values: FilterValues, groups?: FilterGroup[]) =>
	groups ? groups.filter((g) => valueOf(g, values) !== (g.defaultValue ?? "")).length : Object.values(values).filter(Boolean).length;

interface Props {
	groups: FilterGroup[];
	values: FilterValues;
	onChange: (values: FilterValues) => void;
}

/** Botón de filtros junto al buscador: muestra cuántos hay activos y abre una hoja desde abajo para elegirlos. */
export const FilterButton = ({ groups, values, onChange }: Props) => {
	const { colors } = useTheme();
	const [open, setOpen] = useState(false);
	const [draft, setDraft] = useState<FilterValues>(values);
	const count = activeFilterCount(values, groups);

	const show = () => {
		setDraft(values);
		setOpen(true);
	};

	return (
		<>
			<TouchableOpacity onPress={show} hitSlop={8} style={styles.button} accessibilityRole="button" accessibilityLabel={count > 0 ? `Filtros, ${count} activos` : "Filtros"}>
				<Ionicons name="options-outline" size={22} color={colors.textPrimaryLight} />
				{count > 0 && (
					<View style={[styles.badge, { backgroundColor: colors.businessBg }]}>
						<Text style={{ color: colors.textOnPrimary, fontSize: 10, fontWeight: FontWeight.bold }}>{count}</Text>
					</View>
				)}
			</TouchableOpacity>

			<AnimatedModal visible={open} onRequestClose={() => setOpen(false)} variant="sheet">
				<View style={[styles.sheet, { backgroundColor: colors.surfaceLight }]}>
					<Text style={[styles.title, { color: colors.textPrimaryLight }]}>Filtros</Text>
					<ScrollView style={styles.body} contentContainerStyle={styles.bodyContent}>
						{groups.map((g) => (
							<View key={g.key} style={styles.group}>
								<Text style={[styles.groupTitle, { color: colors.textSecondaryLight }]}>{g.title}</Text>
								{g.viewPicker ? (
									<VisualizationPicker
										showLabel={false}
										type={valueOf(g, draft) === "grid" ? "grid" : "list"}
										setType={(type) => setDraft((d) => ({ ...d, [g.key]: type }))}
									/>
								) : (
								<View style={styles.chips}>
									{(g.defaultValue === undefined ? [{ value: "", label: "Todos" }, ...g.options] : g.options).map((o) => {
										const on = valueOf(g, draft) === o.value;
										return (
											<TouchableOpacity
												key={o.value || "all"}
												onPress={() => setDraft((d) => ({ ...d, [g.key]: o.value }))}
												activeOpacity={0.7}
												accessibilityState={{ selected: on }}
												style={[styles.chip, { borderColor: on ? colors.businessBg : colors.borderLight, backgroundColor: on ? colors.businessBg : colors.backgroundLight }]}
											>
												<Text style={{ color: on ? colors.textOnPrimary : colors.textPrimaryLight, fontSize: FontSize.sm }}>{o.label}</Text>
											</TouchableOpacity>
										);
									})}
								</View>
								)}
							</View>
						))}
					</ScrollView>
					<SheetActions
						cancelTitle="Limpiar"
						onCancel={() => {
							onChange({});
							setOpen(false);
						}}
						confirmTitle="Aplicar"
						onConfirm={() => {
							onChange(draft);
							setOpen(false);
						}}
					/>
				</View>
			</AnimatedModal>
		</>
	);
};

const styles = StyleSheet.create({
	button: { padding: Spacing.xs },
	badge: { position: "absolute", top: -2, right: -2, minWidth: 16, height: 16, borderRadius: 8, alignItems: "center", justifyContent: "center", paddingHorizontal: 3 },
	bar: { flexDirection: "row", alignItems: "center", gap: Spacing.sm, marginTop: Spacing.xs },
	summary: { flex: 1, fontSize: FontSize.sm },
	sheet: { flexShrink: 1, borderTopLeftRadius: BorderRadius.xl, borderTopRightRadius: BorderRadius.xl, padding: Spacing.lg, gap: Spacing.sm },
	title: { fontSize: FontSize.lg, fontWeight: FontWeight.bold, marginBottom: Spacing.xs },
	body: { flexGrow: 0, flexShrink: 1 },
	bodyContent: { gap: Spacing.md },
	group: { gap: Spacing.xs },
	groupTitle: { fontSize: FontSize.sm, fontWeight: FontWeight.semibold },
	chips: { flexDirection: "row", flexWrap: "wrap", gap: Spacing.sm },
	chip: { paddingVertical: Spacing.sm, paddingHorizontal: Spacing.md, borderRadius: BorderRadius.md, borderWidth: 1 },
});

/**
 * Fila bajo el buscador, como en el Inicio del cliente: el botón de filtros a la izquierda, a su lado lo que está
 * filtrado (en texto) y, a la derecha, lo que pase como `children` (p. ej. el selector Lista / Cuadrícula).
 */
export const FilterBar = ({ groups, values, onChange, children }: Props & { children?: React.ReactNode }) => {
	const { colors } = useTheme();
	const summary = groups
		.map((g) => g.options.find((o) => o.value === values[g.key])?.label)
		.filter(Boolean)
		.join(" · ");
	return (
		<View style={styles.bar}>
			<FilterButton groups={groups} values={values} onChange={onChange} />
			<Text numberOfLines={1} style={[styles.summary, { color: colors.textSecondaryLight }]}>
				{summary}
			</Text>
			{children}
		</View>
	);
};
