import { useFormErrors } from "@coco/shared/hooks/useFormErrors";
import { useEffect, useRef, useState } from "react";
import { ScrollView, StyleSheet, useWindowDimensions, View } from "react-native";
import { AddressFields } from "@coco/shared/components/AddressFields";
import { AnimatedModal } from "@coco/shared/components/AnimatedModal";
import { InputField } from "@coco/shared/components/InputField";
import { PrimaryButton } from "@coco/shared/components/PrimaryButton";
import { SecondaryButton } from "@coco/shared/components/SecondaryButton";
import { SheetActions } from "@coco/shared/components/SheetActions";
import { Text } from "@coco/shared/components/Typography";
import { BorderRadius, FontSize, FontWeight, Spacing } from "@coco/shared/config/theme";
import { useTheme } from "@coco/shared/hooks/useTheme";
import { useAddressMap } from "@coco/shared/hooks/useAddressMap";
import { isValidGeo } from "@coco/shared/utils/maps";
import { streetAt } from "@coco/shared/utils/geocoding";
import { plain } from "@coco/shared/utils/text";
import type { GeoLocation } from "@coco/shared/core/entities";
import { AddressField, AddressParts, formatAddress, validateAddressFields } from "@coco/shared/utils/address";

/** Lugar donde se hace (o se recoge) un mandado. */
export interface PickupPlace {
	name: string;
	parts: AddressParts;
	/** Punto marcado en el mapa: es el de la parada en el mapa que ve el cliente mientras el repartidor hace el mandado. */
	location?: GeoLocation | null;
}

interface Props {
	visible: boolean;
	title: string;
	/** Con mapa para marcar el punto. */
	pinnable?: boolean;
	/** Lo que se muestra al abrir: el lugar ya aceptado o los datos de la dirección predeterminada. */
	initial: PickupPlace;
	onClose: () => void;
	onAccept: (place: PickupPlace) => void;
}

/** Hoja inferior con el nombre del lugar y los mismos campos del alta de dirección. Cancelar descarta los cambios. */
export const PickupSheet = ({ visible, onClose, ...props }: Props) => (
	<AnimatedModal visible={visible} onRequestClose={onClose} variant="sheet">
		<Sheet onClose={onClose} {...props} />
	</AnimatedModal>
);

const Sheet = ({ title, pinnable, initial, onClose, onAccept }: Omit<Props, "visible">) => {
	const { colors } = useTheme();
	const maxSheetHeight = useWindowDimensions().height * 0.85;
	const [name, setName] = useState(initial.name);
	const [parts, setParts] = useState(initial.parts);
	const [nameError, setNameError] = useState<string>();
	const [errors, setErrors] = useState<Partial<Record<AddressField, string>>>({});
	const PinField = useAddressMap();
	const [location, setLocation] = useState(initial.location ?? null);
	/** Calle del punto que la persona marcó, cuando no es la que escribió: ella decide si la usa. */
	const [suggestion, setSuggestion] = useState<string | null>(null);
	const currentStreet = useRef(parts.street);
	useEffect(() => {
		currentStreet.current = parts.street;
	}, [parts.street]);

	// Para quien no recuerda su dirección: del pin sale la calle. Si el campo está vacío se llena; si ya tenía otra, se pregunta.
	const pinned = (next: GeoLocation) => {
		setLocation(next);
		setSuggestion(null);
		streetAt(next)
			.then((street) => {
				if (!street || plain(street) === plain(currentStreet.current)) return;
				if (!currentStreet.current.trim()) {
					setParts((all) => ({ ...all, street }));
					setErrors({});
				} else {
					setSuggestion(street);
				}
			})
			.catch(() => undefined);
	};
	const form = useFormErrors();

	const accept = () => {
		const found = validateAddressFields(parts);
		const nameProblem = name.trim().length < 3 ? "Escribe el nombre del lugar" : undefined;
		setNameError(nameProblem);
		setErrors(found);
		// Con mapa el lugar debe tener su pin: la parada se dibuja en el mapa que ve el cliente.
		const pinProblem = pinnable && PinField && !isValidGeo(location) ? "Mueve el mapa y marca el pin del lugar." : undefined;
		if (!form.report({ name: nameProblem, ...found, pin: pinProblem })) return;
		onAccept({ name: name.trim(), parts, location });
		onClose();
	};

	return (
		<View style={[styles.sheet, { maxHeight: maxSheetHeight, backgroundColor: colors.surfaceLight }]}>
			<Text style={[styles.title, { color: colors.textPrimaryLight }]}>{title}</Text>
			<ScrollView style={styles.scroll} keyboardShouldPersistTaps="handled" showsVerticalScrollIndicator={false}>
				<InputField
					label="Nombre del lugar"
					value={name}
					onChangeText={(v) => {
						setName(v);
						setNameError(undefined);
					}}
					placeholder="Negocio, banco u oficina"
					maxLength={60}
					error={nameError}
				/>
				<AddressFields
					value={parts}
					onChange={(v) => {
						// Otra zona (retocar calle, número o referencias no cuenta): el punto marcado ya no vale.
						if (zoneOf(v) !== zoneOf(parts)) {
							setLocation(null);
							setSuggestion(null);
						}
						setParts(v);
						setErrors({});
					}}
					errors={errors}
					singleColumn
				/>
				{pinnable && PinField && <PinField value={location} parts={parts} onChange={pinned} />}
				{suggestion && (
					<View style={[styles.suggestion, { borderColor: colors.borderLight, backgroundColor: colors.inputBg }]}>
						<Text style={{ color: colors.textPrimaryLight }}>
							El pin está en «{suggestion}». ¿Cambiar la calle de la dirección?
						</Text>
						<View style={styles.suggestionActions}>
							<SecondaryButton title="No, dejarla" style={styles.suggestionButton} onPress={() => setSuggestion(null)} />
							<PrimaryButton
								title="Sí, cambiarla"
								style={styles.suggestionButton}
								onPress={() => {
									setParts({ ...parts, street: suggestion });
									setSuggestion(null);
									setErrors({});
								}}
							/>
						</View>
					</View>
				)}
			</ScrollView>
			<SheetActions notice={form.notice} onCancel={onClose} confirmTitle="Aceptar" onConfirm={accept} />
		</View>
	);
};

/** Lo que fija el punto en el mapa: estado, municipio, colonia y código postal. */
const zoneOf = (p: AddressParts) => [p.state, p.municipality, p.locality, p.postalCode].join("|");

const styles = StyleSheet.create({
	suggestion: { marginTop: Spacing.sm, padding: Spacing.md, borderWidth: 1, borderRadius: BorderRadius.md, gap: Spacing.sm },
	suggestionActions: { flexDirection: "row", gap: Spacing.sm },
	suggestionButton: { flex: 1 },
	sheet: { padding: Spacing.lg, gap: Spacing.sm, borderTopLeftRadius: BorderRadius.xl, borderTopRightRadius: BorderRadius.xl, flexShrink: 1 },
	title: { fontSize: FontSize.lg, fontWeight: FontWeight.bold },
	scroll: { flexShrink: 1 },
});
