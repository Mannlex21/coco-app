import { ReactNode, useCallback, useEffect, useRef, useState } from "react";
import { ActivityIndicator, AppState, KeyboardAvoidingView, Platform, ScrollView, StyleSheet, TouchableOpacity, View } from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { useTabBarBottom } from "@coco/shared/components/FloatingTabBar";
import { Text } from "@coco/shared/components/Typography";
import { AddressFields, InputField, PrimaryButton, ScreenHeader } from "@coco/shared/components";
import { BorderRadius, FontSize, FontWeight, Spacing } from "@coco/shared/config/theme";
import { useTheme } from "@coco/shared/hooks/useTheme";
import { useRoleColor } from "@coco/shared/hooks/useRoleColor";
import { useDialog } from "@coco/shared/providers";
import { useFormKeys } from "@coco/shared/hooks/useFormKeys";
import { AddressField, AddressParts, emptyAddress, mergeDetected, partsFromPlace, validateAddressFields } from "@coco/shared/utils/address";
import { useAddressLocator } from "@coco/shared/hooks/useAddressLocator";
import { SavedAddress, useAddresses } from "@coco/shared/hooks/useAddresses";

const PRESETS = ["Casa", "Trabajo", "Otra"];

interface EditorProps {
	editing?: SavedAddress;
	/** Contenido arriba del formulario (p. ej. la explicación de la pantalla de dirección obligatoria). */
	intro?: ReactNode;
	onSaved: () => void;
}

/** Nombre + campos de la dirección + Guardar. Lo usan el formulario de dirección y la dirección obligatoria. */
export const AddressEditor = ({ editing, intro, onSaved }: EditorProps) => {
	const { colors } = useTheme();
	const accent = useRoleColor();
	const bottomInset = useTabBarBottom();
	const { showDialog } = useDialog();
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
		const nameProblem = name.length < 2 ? "Escribe un nombre para la dirección." : undefined;
		setNameError(nameProblem);
		setFieldErrors(found);
		if (nameProblem || Object.keys(found).length > 0) return;
		setSaving(true);
		try {
			if (editing) await update(editing.id, name, parts, coords.current ?? undefined);
			else await add(name, parts, coords.current ?? undefined);
			onSaved();
		} catch (err: any) {
			showDialog({ title: "No se pudo guardar", message: err?.message ?? "Inténtalo de nuevo.", intent: "error" });
		} finally {
			setSaving(false);
		}
	};

	return (
		<KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === "ios" ? "padding" : undefined}>
			<ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled" showsVerticalScrollIndicator={false}>
				{intro}
				<View style={styles.chips}>
					{PRESETS.map((p) => (
						<TouchableOpacity
							key={p}
							onPress={() => setPreset(p)}
							style={[styles.chip, { backgroundColor: p === preset ? accent : colors.inputBg }]}
						>
							<Text
								style={{
									color: p === preset ? colors.textOnPrimary : colors.textPrimaryLight,
									fontWeight: FontWeight.semibold,
								}}
							>
								{p}
							</Text>
						</TouchableOpacity>
					))}
				</View>
				{preset === "Otra" && (
					<InputField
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
				<AddressFields
					value={parts}
					onChange={(v) => {
						setParts(v);
						setFieldErrors({});
					}}
					errors={fieldErrors}
					editable={!saving}
				/>
			</ScrollView>
			<View style={[styles.footer, { paddingBottom: Math.max(bottomInset, Spacing.md) }]}>
				<View style={styles.footerRow}>
					{locator && (
						<TouchableOpacity
							style={[styles.locate, { borderColor: accent, backgroundColor: colors.surfaceLight }]}
							onPress={() => void detect(true)}
							disabled={locating || saving}
							activeOpacity={0.8}
							accessibilityRole="button"
							accessibilityLabel="Usar mi ubicación"
						>
							{locating ? (
								<ActivityIndicator color={accent} />
							) : (
								<Ionicons name="locate-outline" size={24} color={accent} />
							)}
						</TouchableOpacity>
					)}
					<PrimaryButton title="Guardar dirección" loading={saving} onPress={save} style={styles.save} />
				</View>
			</View>
		</KeyboardAvoidingView>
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
				title={editing ? "Editar dirección" : "Nueva dirección"}
				onBack={() => navigation.goBack()}
				fontSizeTitle={FontSize.xl}
			/>
			<AddressEditor editing={editing} onSaved={() => navigation.goBack()} />
		</View>
	);
};

const styles = StyleSheet.create({
	content: { padding: Spacing.md },
	chips: { flexDirection: "row", gap: Spacing.sm, marginBottom: Spacing.xs, marginLeft: 5 },
	chip: { paddingHorizontal: Spacing.md, paddingVertical: Spacing.xs, borderRadius: BorderRadius.md },
	footer: { paddingHorizontal: Spacing.md, paddingTop: Spacing.sm },
	footerRow: { flexDirection: "row", gap: Spacing.sm, alignItems: "center", justifyContent: "center" },
	locate: { width: 48, minHeight: 48, borderWidth: 1, borderRadius: BorderRadius.md, alignItems: "center", justifyContent: "center" },
	save: { flex: 1, width: "auto", maxWidth: 420 },
});
