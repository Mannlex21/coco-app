import { useMemo, useState } from "react";
import { StyleSheet, View } from "react-native";
import { Text } from "@coco/shared/components/Typography";
import { CustomDropdown } from "@coco/shared/components/CustomDropdown";
import { FieldError } from "@coco/shared/components/FieldError";
import { InputField } from "@coco/shared/components/InputField";
import { ColumnBreak, FormColumns } from "@coco/shared/components/FormColumns";
import { FontSize, FontWeight, Spacing } from "@coco/shared/config/theme";
import { useTheme } from "@coco/shared/hooks/useTheme";
import { useFormKeys } from "@coco/shared/hooks/useFormKeys";
import {
	AddressField,
	AddressParts,
	STATE_NAMES,
	lookupPostalCode,
	matchZone,
	municipalitiesOf,
	zonesOf,
} from "@coco/shared/utils/address";

interface Props {
	value: AddressParts;
	onChange: (next: AddressParts) => void;
	editable?: boolean;
	/** Sin partir en dos columnas en tablet (p. ej. cuando el formulario que lo contiene ya está en columnas). */
	singleColumn?: boolean;
	/** Sin el campo de referencias (cuando se piden en otro paso). */
	hideNotes?: boolean;
	/** Errores por campo (de validateAddressFields): se muestran bajo cada campo. */
	errors?: Partial<Record<AddressField, string>>;
}

const toOptions = (list: readonly string[]) => list.map((v) => ({ label: v, value: v }));
const STATE_OPTIONS = toOptions(STATE_NAMES);
const OTHER = "__otra__";
/** Valor de la opción «ciudad y colonias» (zona base) en el selector de zona. */
const BASE_ZONE = "__base__";

/**
 * Campos de dirección: País → Código postal (rellena Estado y Municipio y ofrece sus colonias) → Estado →
 * Municipio → Colonia → (Zona de entrega) → calle. Si el código postal no existe, todo se puede llenar a mano. Lo usan
 * cliente y negocio.
 *
 * La zona de entrega es la localidad lejos de la cabecera donde queda la dirección (ej. Coamiles, en Tuxpan): se asigna
 * sola cuando la colonia elegida es una de esas localidades y, si la colonia se escribe a mano, se elige de la lista.
 */
export const AddressFields = ({ value, onChange, editable = true, singleColumn = false, hideNotes = false, errors = {} }: Props) => {
	const { colors } = useTheme();
	const keys = useFormKeys();
	const set = (patch: Partial<AddressParts>) => onChange({ ...value, ...patch });
	// El usuario eligió "Otra" para escribir una colonia que no está en la lista de su código postal.
	const [otherLocality, setOtherLocality] = useState(false);
	const postal = useMemo(() => lookupPostalCode(value.postalCode), [value.postalCode]);
	const complete = value.postalCode.length === 5;
	const listed = !!postal && postal.localities.includes(value.locality);
	const typeLocality = !postal || otherLocality || (!!value.locality && !listed);
	const zones = zonesOf(value.state, value.municipality);

	const changePostalCode = (text: string) => {
		const postalCode = text.replace(/\D/g, "").slice(0, 5);
		const found = lookupPostalCode(postalCode);
		if (!found) return set({ postalCode }); // incompleto o inexistente: no se toca lo demás
		setOtherLocality(false);
		// Una sola colonia: se elige sola; si la que había ya es de este CP se conserva.
		const locality = found.localities.includes(value.locality)
			? value.locality
			: found.localities.length === 1
				? found.localities[0]
				: "";
		set({
			postalCode,
			state: found.state,
			municipality: found.municipality,
			locality,
			zone: matchZone(found.state, found.municipality, locality),
		});
	};
	const label = (text: string) => (
		<Text style={[styles.label, { color: colors.textSecondaryLight }]}>{text}</Text>
	);

	return (
		// La envoltura evita que el espaciado de la sección se sume a etiqueta y renglón de error de cada campo.
		<View>
			<FormColumns>
				<InputField flush label="País" value={value.country} editable={false} error={undefined} />
				<InputField
					flush
					label="Código postal"
					placeholder="5 dígitos: rellena estado, municipio y colonias"
					value={value.postalCode}
					onChangeText={changePostalCode}
					keyboardType="number-pad"
					maxLength={5}
					error={errors.postalCode}
					editable={editable}
					{...keys.next(0)}
				/>
				{complete && !postal && (
					<Text style={[styles.hint, { color: colors.textSecondaryLight }]}>
						No encontramos ese código postal. Revísalo o llena estado, municipio y colonia a mano.
					</Text>
				)}

				<View>
					{label("Estado")}
					<CustomDropdown
						placeholder="Selecciona el estado"
						options={STATE_OPTIONS}
						value={value.state || null}
						// Al cambiar de estado el municipio anterior ya no aplica.
						onChange={(v) => editable && set({ state: v ?? "", municipality: "", zone: "" })}
						colors={colors}
					/>
					<FieldError flush message={errors.state} />
				</View>

				<View>
					{label("Municipio")}
					<CustomDropdown
						placeholder={value.state ? "Selecciona el municipio" : "Primero elige el estado"}
						options={toOptions(municipalitiesOf(value.state))}
						value={value.municipality || null}
						onChange={(v) =>
							editable && value.state && set({ municipality: v ?? "", zone: matchZone(value.state, v ?? "", value.locality) })
						}
						colors={colors}
					/>
					<FieldError flush message={errors.municipality} />
				</View>

				{!singleColumn && <ColumnBreak />}
				{postal && (
					<View>
						{label("Colonia o localidad")}
						<CustomDropdown
							placeholder="Selecciona la colonia"
							options={[...toOptions(postal.localities), { label: "Otra (escribirla)", value: OTHER }]}
							value={typeLocality ? OTHER : value.locality || null}
							onChange={(v) => {
								if (!editable) return;
								setOtherLocality(v === OTHER);
								const locality = v && v !== OTHER ? v : "";
								// Colonia de la lista: su zona sale sola. «Otra»: se conserva la que ya había.
								set({ locality, zone: locality ? matchZone(value.state, value.municipality, locality) : value.zone });
							}}
							colors={colors}
						/>
						<FieldError flush message={typeLocality ? undefined : errors.locality} />
					</View>
				)}
				{typeLocality && (
					<InputField
						flush
						label={postal ? "Nombre de la colonia" : "Colonia o localidad"}
						placeholder="Ej. Centro"
						value={value.locality}
						// Si lo escrito es el nombre de una zona foránea (ej. «Coamiles») se asigna sola.
						onChangeText={(locality) => set({ locality, zone: matchZone(value.state, value.municipality, locality) || value.zone })}
						maxLength={40}
						error={errors.locality}
						editable={editable}
						{...keys.next(1)}
					/>
				)}
				{zones.length > 0 &&
					(typeLocality ? (
						<View>
							{label("Zona de entrega")}
							<CustomDropdown
								placeholder="Selecciona la zona"
								options={[
									{ label: value.municipality, value: BASE_ZONE },
									...zones.map((z) => ({ label: z, value: z })),
								]}
								value={value.zone || BASE_ZONE}
								onChange={(v) => editable && set({ zone: v && v !== BASE_ZONE ? v : "" })}
								colors={colors}
							/>
							<Text style={[styles.hint, { color: colors.textSecondaryLight }]}>
								Si estás fuera de la ciudad elige tu localidad: el costo y los repartidores disponibles son distintos.
							</Text>
							<FieldError flush message={errors.zone} />
						</View>
					) : (
						!!value.zone && (
							<Text style={[styles.hint, { color: colors.textSecondaryLight }]}>
								Zona de entrega: {value.zone} (fuera de la ciudad). El envío puede costar más y tener menos repartidores.
							</Text>
						)
					))}
				<InputField
					flush
					label="Calle"
					placeholder="Ej. Calle Nacional"
					value={value.street}
					onChangeText={(street) => set({ street })}
					maxLength={60}
					error={errors.street}
					editable={editable}
					{...keys.next(2)}
				/>
				<View style={styles.row}>
					<View style={styles.half}>
						<InputField
							flush
							label="Núm. exterior"
							placeholder="12 o S/N"
							value={value.extNumber}
							onChangeText={(extNumber) => set({ extNumber })}
							maxLength={8}
							error={errors.extNumber}
							editable={editable}
							{...keys.next(3)}
						/>
					</View>
					<View style={styles.half}>
						<InputField
							flush
							label="Núm. interior (opcional)"
							value={value.intNumber}
							error={undefined}
							onChangeText={(intNumber) => set({ intNumber })}
							maxLength={8}
							editable={editable}
							{...keys.next(4)}
						/>
					</View>
				</View>
				{!hideNotes && <InputField
					flush
					label="Referencias (opcional)"
					placeholder="Ej. Portón azul, frente a la tienda"
					value={value.notes}
					error={undefined}
					onChangeText={(notes) => set({ notes })}
					{...keys.field(5)} multiline
					maxLength={100}
					editable={editable}
				/>}
			</FormColumns>
		</View>
	);
};

const styles = StyleSheet.create({
	label: { fontSize: FontSize.sm, fontWeight: FontWeight.semibold, marginBottom: 6, marginTop: 10 },
	hint: { fontSize: FontSize.sm },
	row: { flexDirection: "row", gap: Spacing.sm },
	half: { flex: 1 },
});
