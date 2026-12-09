import { useMemo, useState } from "react";
import { StyleSheet, View } from "react-native";
import { Text } from "@coco/shared/components/Typography";
import { CustomDropdown } from "@coco/shared/components/CustomDropdown";
import { InputField } from "@coco/shared/components/InputField";
import { FontSize, FontWeight } from "@coco/shared/config/theme";
import { useTheme } from "@coco/shared/hooks/useTheme";
import { AddressField, AddressParts, STATE_NAMES, lookupPostalCode, municipalitiesOf } from "@coco/shared/utils/address";

interface Props {
	value: AddressParts;
	onChange: (next: AddressParts) => void;
	editable?: boolean;
	/** Errores por campo (de validateAddressFields): se muestran bajo cada campo. */
	errors?: Partial<Record<AddressField, string>>;
}

const toOptions = (list: readonly string[]) => list.map((v) => ({ label: v, value: v }));
const STATE_OPTIONS = toOptions(STATE_NAMES);
const OTHER = "__otra__";

/**
 * Campos de dirección: País → Código postal (rellena Estado y Municipio y ofrece sus colonias) → Estado →
 * Municipio → Colonia → calle. Si el código postal no existe, todo se puede llenar a mano. Lo usan cliente y negocio.
 */
export const AddressFields = ({ value, onChange, editable = true, errors = {} }: Props) => {
	const { colors } = useTheme();
	const set = (patch: Partial<AddressParts>) => onChange({ ...value, ...patch });
	// El usuario eligió "Otra" para escribir una colonia que no está en la lista de su código postal.
	const [otherLocality, setOtherLocality] = useState(false);
	const postal = useMemo(() => lookupPostalCode(value.postalCode), [value.postalCode]);
	const complete = value.postalCode.length === 5;
	const listed = !!postal && postal.localities.includes(value.locality);
	const typeLocality = !postal || otherLocality || (!!value.locality && !listed);

	const changePostalCode = (text: string) => {
		const postalCode = text.replace(/\D/g, "").slice(0, 5);
		const found = lookupPostalCode(postalCode);
		if (!found) return set({ postalCode }); // incompleto o inexistente: no se toca lo demás
		setOtherLocality(false);
		set({
			postalCode,
			state: found.state,
			municipality: found.municipality,
			// Una sola colonia: se elige sola; si la que había ya es de este CP se conserva.
			locality: found.localities.includes(value.locality)
				? value.locality
				: found.localities.length === 1
					? found.localities[0]
					: "",
		});
	};
	const label = (text: string) => (
		<Text style={[styles.label, { color: colors.textSecondaryLight }]}>{text}</Text>
	);

	return (
		<View>
			<InputField label="País" value={value.country} editable={false} />
			<InputField
				label="Código postal"
				placeholder="5 dígitos: rellena estado, municipio y colonias"
				value={value.postalCode}
				onChangeText={changePostalCode}
				keyboardType="number-pad"
				maxLength={5}
				error={errors.postalCode}
				editable={editable}
			/>
			{complete && !postal && (
				<Text style={[styles.hint, { color: colors.textSecondaryLight }]}>
					No encontramos ese código postal. Revísalo o llena estado, municipio y colonia a mano.
				</Text>
			)}

			<View style={styles.field}>
				{label("Estado")}
				<CustomDropdown
					placeholder="Selecciona el estado"
					options={STATE_OPTIONS}
					value={value.state || null}
					// Al cambiar de estado el municipio anterior ya no aplica.
					onChange={(v) => editable && set({ state: v ?? "", municipality: "" })}
					colors={colors}
				/>
				{!!errors.state && <Text style={[styles.error, { color: colors.error }]}>{errors.state}</Text>}
			</View>

			<View style={styles.field}>
				{label("Municipio")}
				<CustomDropdown
					placeholder={value.state ? "Selecciona el municipio" : "Primero elige el estado"}
					options={toOptions(municipalitiesOf(value.state))}
					value={value.municipality || null}
					onChange={(v) => editable && value.state && set({ municipality: v ?? "" })}
					colors={colors}
				/>
				{!!errors.municipality && <Text style={[styles.error, { color: colors.error }]}>{errors.municipality}</Text>}
			</View>

			{postal && (
				<View style={styles.field}>
					{label("Colonia o localidad")}
					<CustomDropdown
						placeholder="Selecciona la colonia"
						options={[...toOptions(postal.localities), { label: "Otra (escribirla)", value: OTHER }]}
						value={typeLocality ? OTHER : value.locality || null}
						onChange={(v) => {
							if (!editable) return;
							setOtherLocality(v === OTHER);
							set({ locality: v && v !== OTHER ? v : "" });
						}}
						colors={colors}
					/>
					{!typeLocality && !!errors.locality && <Text style={[styles.error, { color: colors.error }]}>{errors.locality}</Text>}
				</View>
			)}
			{typeLocality && (
				<InputField
					label={postal ? "Nombre de la colonia" : "Colonia o localidad"}
					placeholder="Ej. Centro"
					value={value.locality}
					onChangeText={(locality) => set({ locality })}
					maxLength={40}
					error={errors.locality}
					editable={editable}
				/>
			)}
			<InputField
				label="Calle"
				placeholder="Ej. Calle Nacional"
				value={value.street}
				onChangeText={(street) => set({ street })}
				maxLength={60}
				error={errors.street}
				editable={editable}
			/>
			<View style={styles.row}>
				<View style={styles.half}>
					<InputField
						label="Núm. exterior"
						placeholder="12 o S/N"
						value={value.extNumber}
						onChangeText={(extNumber) => set({ extNumber })}
						maxLength={8}
						error={errors.extNumber}
						editable={editable}
					/>
				</View>
				<View style={styles.half}>
					<InputField
						label="Núm. interior (opcional)"
						value={value.intNumber}
						onChangeText={(intNumber) => set({ intNumber })}
						maxLength={8}
						editable={editable}
					/>
				</View>
			</View>
			<InputField
				label="Referencias (opcional)"
				placeholder="Ej. Portón azul, frente a la tienda"
				value={value.notes}
				onChangeText={(notes) => set({ notes })}
				multiline
				maxLength={100}
				editable={editable}
			/>
		</View>
	);
};

const styles = StyleSheet.create({
	field: { margin: 5 },
	label: { fontSize: FontSize.sm, fontWeight: FontWeight.semibold, marginBottom: 6, marginTop: 10 },
	hint: { fontSize: FontSize.sm, marginHorizontal: 5 },
	row: { flexDirection: "row" },
	half: { flex: 1 },
	error: { fontSize: FontSize.sm, marginTop: 4, marginLeft: 4 },
});
