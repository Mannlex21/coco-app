import { ReactNode, useState } from "react";
import { KeyboardAvoidingView, Platform, ScrollView, StyleSheet, TouchableOpacity, View } from "react-native";
import { useTabBarBottom } from "@coco/shared/components/FloatingTabBar";
import { Text } from "@coco/shared/components/Typography";
import { AddressFields, InputField, PrimaryButton, ScreenHeader } from "@coco/shared/components";
import { BorderRadius, FontSize, FontWeight, Spacing } from "@coco/shared/config/theme";
import { useTheme } from "@coco/shared/hooks/useTheme";
import { useRoleColor } from "@coco/shared/hooks/useRoleColor";
import { useDialog } from "@coco/shared/providers";
import { AddressField, AddressParts, emptyAddress, validateAddressFields } from "@coco/shared/utils/address";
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
				<PrimaryButton title="Guardar dirección" loading={saving} onPress={save} />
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
});
