import { useState } from "react";
import {
	ScrollView,
	StyleSheet,
	TouchableOpacity,
	View,
	useWindowDimensions,
} from "react-native";
import { Text } from "@coco/shared/components/Typography";
import { Ionicons } from "@expo/vector-icons";
import {
	BorderRadius,
	FontSize,
	FontWeight,
	Spacing,
} from "@coco/shared/config/theme";
import { useTheme } from "@coco/shared/hooks/useTheme";
import { useDialog } from "@coco/shared/providers";
import { AnimatedModal } from "@coco/shared/components/AnimatedModal";
import { InputField } from "@coco/shared/components/InputField";
import { PrimaryButton } from "@coco/shared/components/PrimaryButton";
import { SecondaryButton } from "@coco/shared/components/SecondaryButton";
import { useAddresses } from "@/hooks/useAddresses";

const PRESETS = ["Casa", "Trabajo", "Otra"];

interface Props {
	visible: boolean;
	onClose: () => void;
}

/** Elige la dirección de entrega o agrega una nueva (tabla user_addresses). */
export const AddressSheet = ({ visible, onClose }: Props) => (
	<AnimatedModal visible={visible} onRequestClose={onClose} variant="sheet">
		{/* AnimatedModal desmonta sus hijos al cerrarse: el formulario se reinicia solo. */}
		<Sheet onClose={onClose} />
	</AnimatedModal>
);

const Sheet = ({ onClose }: { onClose: () => void }) => {
	const { colors } = useTheme();
	// Crece con su contenido hasta este alto; solo entonces se desplaza por dentro.
	const maxSheetHeight = useWindowDimensions().height * 0.85;
	const { showDialog } = useDialog();
	const { addresses, current, select, add, remove } = useAddresses();
	const [adding, setAdding] = useState(addresses.length === 0);
	const [preset, setPreset] = useState("Casa");
	const [customName, setCustomName] = useState("");
	const [text, setText] = useState("");
	const [saving, setSaving] = useState(false);

	const name = preset === "Otra" ? customName.trim() : preset;
	const valid = name.length >= 2 && text.trim().length >= 8;

	const save = async () => {
		setSaving(true);
		try {
			await add(name, text);
			onClose();
		} catch (err: any) {
			showDialog({
				title: "No se pudo guardar",
				message: err?.message ?? "Inténtalo de nuevo.",
				intent: "error",
			});
		} finally {
			setSaving(false);
		}
	};

	const confirmRemove = (id: string, label: string) =>
		showDialog({
			title: "Eliminar dirección",
			message: `¿Quitar "${label}" de tus direcciones?`,
			type: "options",
			intent: "error",
			confirmText: "Eliminar",
			onConfirm: () =>
				remove(id).catch((err) =>
					showDialog({
						title: "No se pudo eliminar",
						message: err?.message ?? "Inténtalo de nuevo.",
						intent: "error",
					}),
				),
		});

	return (
		<View
			style={[
				styles.sheet,
				{
					maxHeight: maxSheetHeight,
					backgroundColor: colors.surfaceLight,
				},
			]}
		>
			<Text style={[styles.title, { color: colors.textPrimaryLight }]}>
				{adding ? "Nueva dirección" : "¿Dónde te entregamos?"}
			</Text>

			{adding ? (
				<>
					<ScrollView
						style={styles.scroll}
						keyboardShouldPersistTaps="handled"
						showsVerticalScrollIndicator={false}
					>
						<View style={styles.chips}>
							{PRESETS.map((p) => (
								<TouchableOpacity
									key={p}
									onPress={() => setPreset(p)}
									style={[
										styles.chip,
										{
											backgroundColor:
												p === preset
													? colors.clientBg
													: colors.inputBg,
										},
									]}
								>
									<Text
										style={{
											color:
												p === preset
													? colors.textOnPrimary
													: colors.textPrimaryLight,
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
								onChangeText={setCustomName}
								placeholder="Ej. Casa de mamá"
								maxLength={30}
							/>
						)}
						<InputField
							label="Dirección"
							value={text}
							onChangeText={setText}
							placeholder="Calle, número, colonia y referencias"
							multiline
						/>
					</ScrollView>
					<PrimaryButton
						title="Guardar dirección"
						disabled={!valid}
						loading={saving}
						onPress={save}
					/>
					{addresses.length > 0 && (
						<SecondaryButton
							title="Volver a mis direcciones"
							onPress={() => setAdding(false)}
							style={{ marginTop: Spacing.sm }}
						/>
					)}
				</>
			) : (
				<>
					<ScrollView
						style={styles.scroll}
						showsVerticalScrollIndicator={false}
						contentContainerStyle={{ gap: Spacing.sm }}
					>
						{addresses.map((a) => {
							const active = a.id === current?.id;
							return (
								<TouchableOpacity
									key={a.id}
									style={[
										styles.row,
										{
											borderColor: active
												? colors.clientBg
												: colors.borderLight,
										},
									]}
									onPress={() => {
										select(a.id);
										onClose();
									}}
									activeOpacity={0.8}
								>
									<Ionicons
										name={
											active
												? "radio-button-on"
												: "radio-button-off"
										}
										size={22}
										color={
											active
												? colors.clientBg
												: colors.textSecondaryLight
										}
									/>
									<View style={{ flex: 1 }}>
										<Text
											style={{
												color: colors.textPrimaryLight,
												fontWeight: FontWeight.bold,
											}}
										>
											{a.name}
										</Text>
										<Text
											style={{
												color: colors.textSecondaryLight,
												fontSize: FontSize.sm,
											}}
											numberOfLines={2}
										>
											{a.address}
										</Text>
									</View>
									<TouchableOpacity
										onPress={() =>
											confirmRemove(a.id, a.name)
										}
										hitSlop={10}
									>
										<Ionicons
											name="trash-outline"
											size={20}
											color={colors.textSecondaryLight}
										/>
									</TouchableOpacity>
								</TouchableOpacity>
							);
						})}
					</ScrollView>
					<PrimaryButton
						title="Agregar dirección"
						onPress={() => setAdding(true)}
					/>
				</>
			)}
			<SecondaryButton title="Cerrar" onPress={onClose} />
		</View>
	);
};

const styles = StyleSheet.create({
	scroll: { flexShrink: 1 },
	sheet: {
		padding: Spacing.lg,
		gap: Spacing.sm,
		borderTopLeftRadius: 20,
		borderTopRightRadius: 20,
	},
	title: { fontSize: FontSize.lg, fontWeight: FontWeight.bold },
	chips: { flexDirection: "row", gap: Spacing.sm, marginBottom: Spacing.xs },
	chip: {
		paddingHorizontal: Spacing.md,
		paddingVertical: Spacing.xs,
		borderRadius: BorderRadius.md,
	},
	row: {
		flexDirection: "row",
		alignItems: "center",
		gap: Spacing.sm,
		padding: Spacing.md,
		borderWidth: 1,
		borderRadius: BorderRadius.md,
	},
});
