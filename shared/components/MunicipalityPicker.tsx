import { useState } from "react";
import { CustomDropdown } from "@coco/shared/components/CustomDropdown";
import { useTheme } from "@coco/shared/hooks/useTheme";
import { STATE_NAMES, municipalitiesOf } from "@coco/shared/utils/address";

const STATE_OPTIONS = STATE_NAMES.map((v) => ({ label: v, value: v }));

/** "Estado|Municipio" → partes (la clave de municipio que usa la base). */
export const splitMunicipalityKey = (key: string) => {
	const [state, municipality] = key.split("|");
	return { state, municipality };
};

interface Props {
	/** Clave "Estado|Municipio" elegida, o null. */
	value: string | null;
	onChange: (key: string | null) => void;
}

/** Estado + municipio del catálogo (shared/data/mexicoGeo). Devuelve la clave solo cuando ambos están elegidos. */
export const MunicipalityPicker = ({ value, onChange }: Props) => {
	const { colors } = useTheme();
	const selected = value ? splitMunicipalityKey(value) : null;
	// El estado se recuerda aunque aún no haya municipio (la clave sigue en null hasta elegirlo).
	const [pendingState, setPendingState] = useState<string | null>(null);
	const state = selected?.state ?? pendingState;

	return (
		<>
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
			<CustomDropdown
				placeholder={state ? "Selecciona el municipio" : "Primero elige el estado"}
				options={municipalitiesOf(state ?? "").map((v) => ({ label: v, value: v }))}
				value={selected?.municipality ?? null}
				onChange={(v) => onChange(state && v ? `${state}|${v}` : null)}
				colors={colors}
			/>
		</>
	);
};
