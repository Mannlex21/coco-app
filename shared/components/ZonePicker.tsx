import { useState } from "react";
import { StyleSheet } from "react-native";
import { Text } from "@coco/shared/components/Typography";
import { FontSize, FontWeight } from "@coco/shared/config/theme";
import { CustomDropdown } from "@coco/shared/components/CustomDropdown";
import { MultiDropdown } from "@coco/shared/components/MultiDropdown";
import { useTheme } from "@coco/shared/hooks/useTheme";
import { STATE_NAMES, municipalitiesOf, splitZoneKey, zonesOf } from "@coco/shared/utils/address";

const STATE_OPTIONS = STATE_NAMES.map((v) => ({ label: v, value: v }));
/** Valor de la opción «zona base» (la cabecera con sus colonias) en el selector de zona. */
const BASE = "__base__";

interface Props {
	/** Clave de zona elegida ("Estado|Municipio" o "Estado|Municipio|Localidad"), o null. */
	value: string | null;
	onChange: (key: string | null) => void;
	/** Rotula cada campo (Estado, Municipio, Zona) sobre su selector. */
	showLabels?: boolean;
}

/**
 * Estado + municipio + zona del catálogo (shared/data/mexicoGeo y mexicoZones). La zona solo se pregunta si el municipio
 * tiene localidades lejos de la cabecera; por defecto es la zona base. Devuelve la clave en cuanto hay municipio.
 */
export const ZonePicker = ({ value, onChange, showLabels = false }: Props) => {
	const { colors } = useTheme();
	const selected = value ? splitZoneKey(value) : null;
	// El estado se recuerda aunque aún no haya municipio (la clave sigue en null hasta elegirlo).
	const [pendingState, setPendingState] = useState<string | null>(null);
	const state = selected?.state || pendingState;
	const municipality = selected?.municipality || null;
	const zones = state && municipality ? zonesOf(state, municipality) : [];

	const label = (text: string) =>
		showLabels && <Text style={[styles.label, { color: colors.textSecondaryLight }]}>{text}</Text>;

	return (
		<>
			{label("Estado")}
			<CustomDropdown
				placeholder="Selecciona el estado"
				options={STATE_OPTIONS}
				value={state}
				onChange={(v) => {
					setPendingState(v);
					if (v !== state) onChange(null);
				}}
				colors={colors}
			/>
			{label("Municipio")}
			<CustomDropdown
				placeholder={state ? "Selecciona el municipio" : "Primero elige el estado"}
				options={municipalitiesOf(state ?? "").map((v) => ({ label: v, value: v }))}
				value={municipality}
				onChange={(v) => onChange(state && v ? `${state}|${v}` : null)}
				colors={colors}
			/>
			{zones.length > 0 && label("Zona")}
			{zones.length > 0 && (
				<CustomDropdown
					placeholder="Selecciona la zona"
					options={[
						{ label: municipality ?? "", value: BASE },
						...zones.map((z) => ({ label: z, value: z })),
					]}
					value={selected?.zone || BASE}
					onChange={(v) => onChange(v && v !== BASE ? `${state}|${municipality}|${v}` : `${state}|${municipality}`)}
					colors={colors}
				/>
			)}
		</>
	);
};

interface MultiProps {
	/** Claves de zona elegidas (todas del mismo municipio). */
	values: string[];
	onChange: (keys: string[]) => void;
	/** Zonas que ya se tienen: aparecen marcadas (sin poder quitarse) y no entran en `values`. */
	existing?: string[];
}

/**
 * Como `ZonePicker`, pero la zona es de selección múltiple: una, varias o todas las del municipio a la vez (la zona base
 * y sus localidades foráneas), para no agregarlas una por una. Elegir el municipio deja marcada su zona base. Para
 * vaciarlo tras agregar, cambiar su `key` desde quien lo usa.
 */
export const ZoneMultiPicker = ({ values, onChange, existing = [] }: MultiProps) => {
	const { colors } = useTheme();
	const first = values[0] ? splitZoneKey(values[0]) : null;
	const [pendingState, setPendingState] = useState<string | null>(first?.state || null);
	const [pendingMunicipality, setPendingMunicipality] = useState<string | null>(first?.municipality || null);
	const state = first?.state || pendingState;
	const municipality = first?.municipality || pendingMunicipality;
	const zones = state && municipality ? zonesOf(state, municipality) : [];
	const baseKey = state && municipality ? `${state}|${municipality}` : null;
	// Las ya agregadas de este municipio salen marcadas; solo las nuevas se emiten.
	const owned = baseKey ? existing.filter((k) => k === baseKey || k.startsWith(`${baseKey}|`)) : [];
	const shown = [...new Set([...owned, ...values])];
	const onlyNew = (keys: string[]) => keys.filter((k) => !existing.includes(k));

	const label = (text: string) => <Text style={[styles.label, { color: colors.textSecondaryLight }]}>{text}</Text>;

	return (
		<>
			{label("Estado")}
			<CustomDropdown
				placeholder="Selecciona el estado"
				options={STATE_OPTIONS}
				value={state}
				onChange={(v) => {
					if (v === state) return;
					setPendingState(v);
					setPendingMunicipality(null);
					onChange([]);
				}}
				colors={colors}
			/>
			{label("Municipio")}
			<CustomDropdown
				placeholder={state ? "Selecciona el municipio" : "Primero elige el estado"}
				options={municipalitiesOf(state ?? "").map((v) => ({ label: v, value: v }))}
				value={municipality}
				onChange={(v) => {
					setPendingMunicipality(v);
					onChange(state && v ? onlyNew([`${state}|${v}`]) : []);
				}}
				colors={colors}
			/>
			{zones.length > 0 && baseKey && (
				<>
					{label("Zonas")}
					<MultiDropdown
						placeholder="Selecciona las zonas"
						allLabel="Todas"
						options={[{ label: municipality ?? "", value: BASE }, ...zones.map((z) => ({ label: z, value: z }))]}
						values={shown.map((k) => splitZoneKey(k).zone || BASE)}
						onChange={(picked) => onChange(onlyNew(picked.map((v) => (v === BASE ? baseKey : `${baseKey}|${v}`))))}
						colors={colors}
					/>
				</>
			)}
		</>
	);
};

const styles = StyleSheet.create({
	label: { fontSize: FontSize.sm, fontWeight: FontWeight.semibold, marginBottom: 6, marginTop: 10 },
});
