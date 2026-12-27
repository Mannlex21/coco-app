import { FormScrollView } from "@coco/shared/components/FormScrollView";
import { SoftKeyboardAvoidingView } from "@coco/shared/components/SoftKeyboardAvoidingView";
import { SingleSelectField } from "@coco/shared/components/SingleSelectField";
import { StickyFooter } from "@coco/shared/components/StickyFooter";
import { useFormErrors } from "@coco/shared/hooks/useFormErrors";
import { ReactNode, useCallback, useContext, useEffect, useRef, useState } from "react";
import { ActivityIndicator, AppState, BackHandler, StyleSheet, TouchableOpacity, View, useWindowDimensions } from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { useTabBarBottom } from "@coco/shared/components/FloatingTabBar";
import { Text } from "@coco/shared/components/Typography";
import { AddressFields, InputField, PrimaryButton, ScreenHeader } from "@coco/shared/components";
import { BorderRadius, FontSize, FontWeight, Spacing } from "@coco/shared/config/theme";
import { useTheme } from "@coco/shared/hooks/useTheme";
import { useRoleColor } from "@coco/shared/hooks/useRoleColor";
import { useDialog } from "@coco/shared/providers";
import { useFormKeys } from "@coco/shared/hooks/useFormKeys";
import { AddressField, AddressParts, emptyAddress, formatAddress, mergeDetected, partsFromPlace, validateAddressFields } from "@coco/shared/utils/address";
import { useAddressLocator } from "@coco/shared/hooks/useAddressLocator";
import { useAddressMap } from "@coco/shared/hooks/useAddressMap";
import { isValidGeo } from "@coco/shared/utils/maps";
import { SavedAddress, useAddresses } from "@coco/shared/hooks/useAddresses";
import { FormSection } from "@coco/shared/components/FormHeadings";
import { useIsTablet, useIsWide } from "@coco/shared/hooks/useIsTablet";
import { InMenu } from "@coco/shared/components/profile/ProfileShell";

const PRESETS = ["Casa", "Trabajo", "Otra"];
const PRESET_ICONS: Record<string, keyof typeof Ionicons.glyphMap> = {
	Casa: "home-outline",
	Trabajo: "briefcase-outline",
	Otra: "location-outline",
};
const PLACE_TYPES = [
	["house", "Casa"],
	["apartment", "Departamento"],
	["office", "Oficina"],
	["other", "Otro"],
];
/** Lo que define dónde queda: si cambia, el punto marcado en el mapa ya no vale. */
// Lo que fija el punto en el mapa: retocar calle o número no lo borra.
const placeOf = (p: AddressParts) => [p.state, p.municipality, p.postalCode, p.locality].join("|");

interface EditorProps {
	editing?: SavedAddress;
	/** Contenido arriba del formulario (p. ej. la explicación de la pantalla de dirección obligatoria). */
	intro?: ReactNode;
	onSaved: () => void;
}

/**
 * Nombre + campos de la dirección + Guardar. Lo usan el formulario de dirección y la dirección obligatoria.
 * Con mapa (useAddressMap) va por pasos: campos → detalles con el pin (PinField).
 */
export const AddressEditor = ({ editing, intro, onSaved }: EditorProps) => {
	const { colors } = useTheme();
	const accent = useRoleColor();
	const bottomInset = useTabBarBottom();
	const { showDialog } = useDialog();
	const validation = useFormErrors();
	const { add, update } = useAddresses();
	// Solo el cliente provee ubicación: sin ella el formulario es el de siempre.
	const locator = useAddressLocator();
	const [locating, setLocating] = useState(false);
	const coords = useRef<{ lat: number; lng: number } | null>(null);
	const afterSettings = useRef(false);

	const [preset, setPreset] = useState(() => (!editing || PRESETS.includes(editing.name) ? editing?.name ?? "Casa" : "Otra"));
	const [customName, setCustomName] = useState(editing && !PRESETS.includes(editing.name) ? editing.name : "");
	const [parts, setParts] = useState<AddressParts>(editing?.parts ?? emptyAddress());
	const [saving, setSaving] = useState(false);
	const keys = useFormKeys();
	const { height: windowHeight } = useWindowDimensions();
	const PinField = useAddressMap();
	const tablet = useIsTablet();
	const inMenu = useContext(InMenu);
	// Dos columnas solo si la pantalla es ancha y no comparte el espacio con el menú.
	const wide = useIsWide() && !inMenu;
	const [step, setStep] = useState<"form" | "details">("form");
	/** Punto del mapa. Solo lo marca la persona (o su ubicación). */
	const [pin, setPin] = useState(isValidGeo(editing?.location) ? editing.location : null);

	const changeParts = (next: AddressParts) => {
		if (placeOf(next) !== placeOf(parts)) setPin(null);
		setParts(next);
		setFieldErrors({});
	};

	// El botón «atrás» del teléfono regresa un paso.
	useEffect(() => {
		if (!PinField || step === "form") return;
		const sub = BackHandler.addEventListener("hardwareBackPress", () => {
			setStep("form");
			return true;
		});
		return () => sub.remove();
	}, [PinField, step]);

	const name = preset === "Otra" ? customName.trim() : preset;
	const [nameError, setNameError] = useState<string | undefined>();
	const [fieldErrors, setFieldErrors] = useState<Partial<Record<AddressField, string>>>({});

	/**
	 * Rellena la dirección con la ubicación del teléfono. `explicit` = el usuario tocó el botón: si no hay permiso se le
	 * explica y se le ofrece abrir los ajustes; al entrar al formulario solo se intenta (sin insistir).
	 */
	const detect = useCallback(
		async (explicit: boolean, ask = true) => {
			if (!locator) return;
			setLocating(true);
			const result = await locator.locate({ ask });
			setLocating(false);
			if (result.status === "ok") {
				coords.current = result.coords;
				const found = partsFromPlace(result.place);
				if (Object.keys(found).length === 0) {
					if (explicit) {
						showDialog({
							title: "No pudimos identificar tu dirección",
							message: "Llena los campos a mano; tu ubicación se guardará con la dirección.",
							intent: "info",
						});
					}
					return;
				}
				setParts((prev) => mergeDetected(prev, found));
				setFieldErrors({});
			} else if (result.status === "denied") {
				if (!explicit) return;
				showDialog({
					title: "La ubicación está desactivada",
					message: "Para llenar tu dirección con tu ubicación, actívala en los ajustes de la app.",
					type: "options",
					intent: "info",
					confirmText: "Ir a ajustes",
					onConfirm: () => {
						afterSettings.current = true;
						locator.openSettings();
					},
				});
			} else if (result.status === "disabled") {
				if (explicit) {
					showDialog({
						title: "Enciende tu ubicación",
						message: "El GPS de tu teléfono está apagado. Enciéndelo y vuelve a intentar.",
						intent: "info",
					});
				}
			} else if (explicit) {
				showDialog({ title: "No se pudo obtener tu ubicación", message: result.message, intent: "error" });
			}
		},
		[locator, showDialog],
	);

	// Al abrir una dirección nueva se pregunta por la ubicación (si la rechaza, el botón de ubicación vuelve a intentarlo).
	useEffect(() => {
		if (!editing) void detect(false);
		// Solo al entrar.
		// eslint-disable-next-line react-hooks/exhaustive-deps
	}, []);

	// Al volver de los ajustes de la app con la ubicación ya activada, se llena sola.
	useEffect(() => {
		const sub = AppState.addEventListener("change", (state) => {
			if (state === "active" && afterSettings.current) {
				afterSettings.current = false;
				void detect(false, false);
			}
		});
		return () => sub.remove();
	}, [detect]);

	const save = async () => {
		const found = validateAddressFields(parts);
		const location = PinField ? (pin ?? { lat: 0, lng: 0 }) : (coords.current ?? undefined);
		const nameProblem = name.length < 2 ? "Escribe un nombre para la dirección." : undefined;
		setNameError(nameProblem);
		setFieldErrors(found);
		// Con mapa el pin es obligatorio: sin él el repartidor no puede ver la parada en el mapa del cliente.
		const pinProblem = PinField && !pin ? "Mueve el mapa y marca el pin en tu puerta." : undefined;
		if (!validation.report({ name: nameProblem, ...found, pin: pinProblem })) return;
		setSaving(true);
		try {
			if (editing) await update(editing.id, name, parts, location);
			else await add(name, parts, location);
			onSaved();
		} catch (err: any) {
			validation.notice.show("error", err?.message ?? "No se pudo guardar. Inténtalo de nuevo.");
		} finally {
			setSaving(false);
		}
	};

	const labelChoice = (
		<>
			<SingleSelectField
				flush
				label="Etiqueta"
				options={PRESETS.map((p) => ({ value: p, label: p, icon: PRESET_ICONS[p] }))}
				value={preset}
				onChange={setPreset}
				disabled={saving}
				error={null}
			/>
			{preset === "Otra" && (
				<InputField
					flush
					label="Nombre"
					value={customName}
					onChangeText={(v) => {
						setCustomName(v);
						setNameError(undefined);
					}}
					placeholder="Ej. Casa de mamá"
					maxLength={30}
					error={nameError}
					{...keys.next(0)}
				/>
			)}
		</>
	);

	const locateButton = locator && (
		<TouchableOpacity
			style={[styles.locate, { borderColor: accent, backgroundColor: colors.surfaceLight }]}
			onPress={() => void detect(true)}
			disabled={locating || saving}
			activeOpacity={0.8}
			accessibilityRole="button"
			accessibilityLabel="Usar mi ubicación"
		>
			{locating ? <ActivityIndicator color={accent} /> : <Ionicons name="locate-outline" size={24} color={accent} />}
		</TouchableOpacity>
	);

	const backButton = () => (
		<TouchableOpacity
			style={[styles.locate, { borderColor: accent, backgroundColor: colors.surfaceLight }]}
			onPress={() => setStep("form")}
			disabled={saving}
			accessibilityRole="button"
			accessibilityLabel="Atrás"
		>
			<Ionicons name="arrow-back" size={24} color={accent} />
		</TouchableOpacity>
	);

	const footer = (children: ReactNode) => (
		<StickyFooter notice={validation.notice} style={[styles.footer, { paddingBottom: Math.max(bottomInset, Spacing.md) }, tablet && [styles.divider, { borderTopColor: colors.borderLight }]]}>
			<View style={styles.footerRow}>{children}</View>
		</StickyFooter>
	);

	const saveButton = <PrimaryButton title="Guardar dirección" loading={saving} onPress={save} style={styles.save} />;

	const openMap = () => {
		const found = validateAddressFields(parts);
		setFieldErrors(found);
		if (validation.report(found)) setStep("details");
	};

	// En tablet todo va en una sola pantalla, sin el paso «Continuar»; en horizontal el mapa queda a la derecha.
	const onePage = tablet && !!PinField;
	const details = !!PinField && step === "details" && !onePage;

	const placeType = (
		<SingleSelectField
			flush
			label="Tipo de lugar"
			placeholder="Opcional"
			options={PLACE_TYPES.map(([value, label]) => ({ value, label }))}
			value={parts.placeType}
			onChange={(placeType) => setParts({ ...parts, placeType })}
			disabled={saving}
			error={null}
		/>
	);
	const notes = (
		<InputField
			flush
			label="Instrucciones para el repartidor (opcional)"
			placeholder="Ej. Portón azul, tocar el timbre"
			value={parts.notes}
			error={undefined}
			onChangeText={(notes) => setParts({ ...parts, notes })}
			{...keys.field(5)}
			multiline
			maxLength={100}
			editable={!saving}
		/>
	);
	const map = onePage && !!PinField && (
		<FormSection title="Ubicación en el mapa">
			<PinField value={pin} parts={parts} onChange={setPin} disabled={saving} height={wide ? Math.max(200, Math.min(440, windowHeight - 340)) : 260} />
		</FormSection>
	);

	return (
		<SoftKeyboardAvoidingView style={{ flex: 1 }}>
			<View style={[styles.flex, wide && onePage && styles.split]}>
			<View style={styles.flex}>
			<FormScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled" showsVerticalScrollIndicator={false}>
				{onePage ? (
					<>
						{intro}
						{!wide && map}
						<FormSection title="Dirección">
							<AddressFields value={parts} onChange={changeParts} errors={fieldErrors} editable={!saving} hideNotes />
						</FormSection>
						<FormSection title="Detalles de entrega">
							<View style={styles.pair}>
								<View style={styles.flex}>{placeType}</View>
								<View style={styles.flex}>{labelChoice}</View>
							</View>
							{notes}
						</FormSection>
					</>
				) : details ? (
					<>
						<FormSection title="Ubicación en el mapa">
							<PinField value={pin} parts={parts} onChange={setPin} disabled={saving} />
							<Text style={[styles.address, { color: colors.textPrimaryLight }]}>{formatAddress({ ...parts, notes: "" })}</Text>
						</FormSection>
						<FormSection title="Detalles de entrega">
							{placeType}
							{notes}
						</FormSection>
						<FormSection title="Nombre de la dirección">
							{labelChoice}
						</FormSection>
					</>
				) : (
					<>
						{intro}
						{!PinField && (
							<FormSection title="Nombre de la dirección">
								{labelChoice}
							</FormSection>
						)}
						<FormSection title="Dirección">
							<AddressFields value={parts} onChange={changeParts} errors={fieldErrors} editable={!saving} hideNotes={!!PinField} />
						</FormSection>
					</>
				)}
			</FormScrollView>
			{footer(
				details ? (
					<>
						{backButton()}
						{saveButton}
					</>
				) : (
					<>
						{locateButton}
						{PinField && !onePage ? <PrimaryButton title="Continuar" onPress={openMap} style={styles.save} /> : saveButton}
					</>
				),
			)}
			</View>
			{wide && onePage && <View style={styles.mapColumn}>{map}</View>}
			</View>
		</SoftKeyboardAvoidingView>
	);
};

/** Formulario de dirección (alta y edición). Lo abren Perfil → Direcciones y, en el cliente, la hoja de entrega. */
export const AddressFormScreen = ({ navigation, route }: any) => {
	const { colors } = useTheme();
	const { addresses } = useAddresses();
	const editing = addresses.find((a) => a.id === route.params?.id);

	return (
		<View style={{ flex: 1, backgroundColor: colors.backgroundLight }}>
			<ScreenHeader
				step
				title={editing ? "Editar dirección" : "Nueva dirección"}
				onBack={() => navigation.goBack()}
				fontSizeTitle={FontSize.xl}
			/>
			<AddressEditor editing={editing} onSaved={() => navigation.goBack()} />
		</View>
	);
};

const styles = StyleSheet.create({
	content: { padding: Spacing.md, gap: Spacing.sm },
	flex: { flex: 1 },
	split: { flexDirection: "row" },
	mapColumn: { flex: 1, padding: Spacing.md },
	pair: { flexDirection: "row", gap: Spacing.sm },
	footer: { paddingHorizontal: Spacing.md, paddingTop: Spacing.sm },
	divider: { borderTopWidth: StyleSheet.hairlineWidth },
	footerRow: { flexDirection: "row", gap: Spacing.sm, alignItems: "center", justifyContent: "center" },
	locate: { width: 48, minHeight: 48, borderWidth: 1, borderRadius: BorderRadius.md, alignItems: "center", justifyContent: "center" },
	save: { flex: 1, width: "auto", maxWidth: 420 },
	address: { fontSize: FontSize.lg, fontWeight: FontWeight.semibold, lineHeight: 24, marginTop: Spacing.md, marginBottom: Spacing.sm },
	// Igual que las etiquetas de los campos (InputField).
});
