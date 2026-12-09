import { useState } from "react";
import { KeyboardAvoidingView, Platform, ScrollView, StyleSheet, TouchableOpacity, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { Text } from "@coco/shared/components/Typography";
import { AddressFields, InputField, PrimaryButton, ScreenHeader } from "@coco/shared/components";
import { BorderRadius, FontSize, FontWeight, Spacing } from "@coco/shared/config/theme";
import { useTheme } from "@coco/shared/hooks/useTheme";
import { useDialog } from "@coco/shared/providers";
import { AddressField, AddressParts, emptyAddress, validateAddressFields } from "@coco/shared/utils/address";
import { useAddresses } from "@/hooks/useAddresses";

const PRESETS = ["Casa", "Trabajo", "Otra"];

/** Formulario de dirección (alta y edición). Lo abren Perfil → Direcciones y el encabezado/hoja de entrega. */
export const AddressFormScreen = ({ navigation, route }: any) => {
	const { colors } = useTheme();
	const insets = useSafeAreaInsets();
	const { showDialog } = useDialog();
	const { addresses, add, update } = useAddresses();
	const editing = addresses.find((a) => a.id === route.params?.id);

	const [preset, setPreset] = useState(() => (!editing || PRESETS.includes(editing.name) ? editing?.name ?? "Casa" : "Otra"));
	const [customName, setCustomName] = useState(editing && !PRESETS.includes(editing.name) ? editing.name : "");
	const [parts, setParts] = useState<AddressParts>(editing?.parts ?? emptyAddress());
	const [saving, setSaving] = useState(false);

	const name = preset === "Otra" ? customName.trim() : preset;
	const [nameError, setNameError] = useState<string | undefined>();
	const [fieldErrors, setFieldErrors] = useState<Partial<Record<AddressField, string>>>({});

	const save = async () => {
		const found = validateAddressFields(parts);
		const nameProblem = name.length < 2 ? "Escribe un nombre para la dirección." : undefined;
		setNameError(nameProblem);
		setFieldErrors(found);
		if (nameProblem || Object.keys(found).length > 0) return;
		setSaving(true);
		try {
			if (editing) await update(editing.id, name, parts);
			else await add(name, parts);
			navigation.goBack();
		} catch (err: any) {
			showDialog({ title: "No se pudo guardar", message: err?.message ?? "Inténtalo de nuevo.", intent: "error" });
		} finally {
			setSaving(false);
		}
	};

	return (
		<KeyboardAvoidingView
			style={{ flex: 1, backgroundColor: colors.backgroundLight }}
			behavior={Platform.OS === "ios" ? "padding" : undefined}
		>
			<ScreenHeader
				title={editing ? "Editar dirección" : "Nueva dirección"}
				onBack={() => navigation.goBack()}
				fontSizeTitle={FontSize.xl}
			/>
			<ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled" showsVerticalScrollIndicator={false}>
				<View style={styles.chips}>
					{PRESETS.map((p) => (
						<TouchableOpacity
							key={p}
							onPress={() => setPreset(p)}
							style={[styles.chip, { backgroundColor: p === preset ? colors.clientBg : colors.inputBg }]}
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
			<View style={[styles.footer, { paddingBottom: Math.max(insets.bottom, Spacing.md) }]}>
				<PrimaryButton title="Guardar dirección" loading={saving} onPress={save} />
			</View>
		</KeyboardAvoidingView>
	);
};

const styles = StyleSheet.create({
	content: { padding: Spacing.md },
	chips: { flexDirection: "row", gap: Spacing.sm, marginBottom: Spacing.xs, marginLeft: 5 },
	chip: { paddingHorizontal: Spacing.md, paddingVertical: Spacing.xs, borderRadius: BorderRadius.md },
	footer: { paddingHorizontal: Spacing.md, paddingTop: Spacing.sm },
});
