import React, { useEffect, useState } from "react";
import { Ionicons } from "@expo/vector-icons";
import { Pressable, ScrollView, StyleSheet, Switch, useWindowDimensions, View } from "react-native";
import { Text, TextInput } from "@coco/shared/components/Typography";
import { AnimatedModal, PrimaryButton, SecondaryButton } from "@coco/shared/components";
import { BorderRadius, FontSize, FontWeight, Spacing } from "@coco/shared/config/theme";
import { useTheme } from "@coco/shared/hooks/useTheme";

type Option = { value: string; label: string };
type IconName = React.ComponentProps<typeof Ionicons>["name"];

export type FormField =
	| { key: string; label: string; type: "text" | "number" | "multiline"; initial?: string; placeholder?: string; hint?: string; required?: boolean; readOnly?: boolean; maxLength?: number }
	| { key: string; label: string; type: "switch"; initial?: boolean; hint?: string }
	| { key: string; label: string; type: "choice"; options: Option[]; initial?: string; hint?: string; required?: boolean }
	| { key: string; label: string; type: "icon"; icons: IconName[]; initial?: string; hint?: string }
	| { key: string; label: string; type: "multichoice"; options: Option[]; initial?: string[]; hint?: string; required?: boolean };

export type FormValues = Record<string, string | boolean | string[]>;

interface Props {
	visible: boolean;
	title: string;
	message?: string;
	fields: FormField[];
	confirmText?: string;
	loading?: boolean;
	/** Contenido libre sobre los campos (p. ej. un resumen de solo lectura). */
	children?: React.ReactNode;
	/** Oculta «Cancelar»: para hojas informativas con un solo botón. */
	hideCancel?: boolean;
	onSubmit: (values: FormValues) => unknown;
	onClose: () => void;
}

const initialValues = (fields: FormField[]): FormValues =>
	Object.fromEntries(
		fields.map((f) => [
			f.key,
			f.type === "switch" ? (f.initial ?? false) : f.type === "multichoice" ? (f.initial ?? []) : (f.initial ?? ""),
		]),
	);

/**
 * Hoja de formulario genérica: sirve para pedir un motivo, un monto, editar un ajuste o
 * dar de alta un giro. Valida lo obligatorio antes de llamar a onSubmit.
 */
export const FormModal = ({ visible, title, message, fields, confirmText = "Guardar", loading, children, hideCancel, onSubmit, onClose }: Props) => {
	const { colors } = useTheme();
	// Crece con su contenido hasta este alto; solo entonces se desplaza por dentro.
	const maxSheetHeight = useWindowDimensions().height * 0.88;
	const [values, setValues] = useState<FormValues>(() => initialValues(fields));
	const [error, setError] = useState<string | null>(null);
	const [pickingIcon, setPickingIcon] = useState<string | null>(null);

	useEffect(() => {
		if (visible) {
			setValues(initialValues(fields));
			setError(null);
		}
		// eslint-disable-next-line react-hooks/exhaustive-deps
	}, [visible]);

	const set = (key: string, v: string | boolean | string[]) => setValues((prev) => ({ ...prev, [key]: v }));

	const submit = () => {
		for (const f of fields) {
			const v = values[f.key];
			const required = "required" in f && f.required;
			if (required && (v === "" || (Array.isArray(v) && v.length === 0))) {
				return setError(`Completa «${f.label}».`);
			}
		}
		setError(null);
		onSubmit(values);
	};

	return (
		<AnimatedModal visible={visible} onRequestClose={onClose} variant="sheet">
			<View style={[styles.sheet, { maxHeight: maxSheetHeight, backgroundColor: colors.surfaceLight, borderColor: colors.borderLight }]}>
				<Text style={[styles.title, { color: colors.textPrimaryLight }]}>{title}</Text>
				{!!message && <Text style={[styles.message, { color: colors.textSecondaryLight }]}>{message}</Text>}

				<ScrollView style={styles.fields} contentContainerStyle={styles.fieldsContent} keyboardShouldPersistTaps="handled">
					{children}
					{fields.map((f) => (
						<View key={f.key} style={styles.field}>
							<Text style={[styles.label, { color: colors.textSecondaryLight }]}>{f.label}</Text>

							{(f.type === "text" || f.type === "number" || f.type === "multiline") && (
								<TextInput
									value={String(values[f.key] ?? "")}
									onChangeText={(t) => set(f.key, t)}
									placeholder={f.placeholder}
									placeholderTextColor={colors.textSecondaryLight}
									keyboardType={f.type === "number" ? "decimal-pad" : "default"}
									multiline={f.type === "multiline"}
									editable={!f.readOnly}
									maxLength={f.maxLength}
									autoCapitalize="none"
									style={[
										styles.input,
										f.type === "multiline" && styles.multiline,
										{
											backgroundColor: colors.inputBg,
											color: f.readOnly ? colors.textSecondaryLight : colors.textPrimaryLight,
										},
									]}
								/>
							)}

							{f.type === "switch" && (
								<Switch
									value={!!values[f.key]}
									onValueChange={(v) => set(f.key, v)}
									style={styles.switch}
									trackColor={{ false: colors.borderLight, true: colors.adminBg }}
									thumbColor={colors.textOnPrimary}
								/>
							)}

							{f.type === "icon" && (
								<Pressable
									onPress={() => setPickingIcon(f.key)}
									accessibilityRole="button"
									accessibilityLabel={f.label}
									style={[styles.iconSelect, { backgroundColor: colors.inputBg }]}
								>
									<Ionicons name={String(values[f.key]) as IconName} size={24} color={colors.textPrimaryLight} />
									<Text style={[styles.iconName, { color: colors.textPrimaryLight }]} numberOfLines={1}>{String(values[f.key])}</Text>
									<Ionicons name="chevron-down" size={18} color={colors.textSecondaryLight} />
								</Pressable>
							)}

							{(f.type === "choice" || f.type === "multichoice") && (
								<View style={styles.chips}>
									{f.options.map((o) => {
										const current = values[f.key];
										const active = Array.isArray(current) ? current.includes(o.value) : current === o.value;
										return (
											<Pressable
												key={o.value}
												onPress={() => {
													if (f.type === "choice") return set(f.key, o.value);
													const list = (current as string[]) ?? [];
													set(f.key, active ? list.filter((x) => x !== o.value) : [...list, o.value]);
												}}
												style={[
													styles.chip,
													{
														borderColor: active ? colors.adminBg : colors.borderStrong,
														backgroundColor: active ? colors.adminBg : colors.surfaceLight,
													},
												]}
											>
												<Text
													style={[
														styles.chipText,
														{ color: active ? colors.textOnPrimary : colors.textPrimaryLight },
													]}
												>
													{o.label}
												</Text>
											</Pressable>
										);
									})}
								</View>
							)}

							{!!f.hint && <Text style={[styles.hint, { color: colors.textSecondaryLight }]}>{f.hint}</Text>}
						</View>
					))}
				</ScrollView>

				{!!error && <Text style={[styles.error, { color: colors.error }]}>{error}</Text>}

				<View style={styles.buttons}>
					{!hideCancel && <SecondaryButton title="Cancelar" onPress={onClose} style={styles.flex} />}
					<View style={styles.flex}>
						<PrimaryButton title={confirmText} onPress={submit} loading={loading} />
					</View>
				</View>
				{fields.map((f) =>
					f.type === "icon" ? (
						<AnimatedModal key={f.key} visible={pickingIcon === f.key} onRequestClose={() => setPickingIcon(null)}>
							<View style={[styles.picker, { backgroundColor: colors.surfaceLight, borderColor: colors.borderLight }]}>
								<Text style={[styles.title, { color: colors.textPrimaryLight }]}>{f.label}</Text>
								<ScrollView contentContainerStyle={styles.iconGrid}>
									{f.icons.map((name) => {
										const active = values[f.key] === name;
										return (
											<Pressable
												key={name}
												onPress={() => {
													set(f.key, name);
													setPickingIcon(null);
												}}
												accessibilityRole="button"
												accessibilityLabel={name}
												accessibilityState={{ selected: active }}
												style={[
													styles.iconCell,
													{
														borderColor: active ? colors.adminBg : colors.borderStrong,
														backgroundColor: active ? colors.adminBg : colors.surfaceLight,
													},
												]}
											>
												<Ionicons name={name} size={30} color={active ? colors.textOnPrimary : colors.textPrimaryLight} />
											</Pressable>
										);
									})}
								</ScrollView>
								<SecondaryButton title="Cancelar" onPress={() => setPickingIcon(null)} />
							</View>
						</AnimatedModal>
					) : null,
				)}
			</View>
		</AnimatedModal>
	);
};

const styles = StyleSheet.create({
	sheet: {
		borderTopLeftRadius: BorderRadius.xl,
		borderTopRightRadius: BorderRadius.xl,
		borderWidth: 1,
		borderBottomWidth: 0,
		padding: Spacing.md,
		gap: Spacing.sm,
	},
	title: { fontSize: FontSize.xl, fontWeight: FontWeight.bold },
	message: { fontSize: FontSize.md },
	fields: { flexGrow: 0, flexShrink: 1 },
	fieldsContent: { gap: Spacing.md, paddingVertical: Spacing.sm },
	field: { gap: 6 },
	label: { fontSize: FontSize.sm, fontWeight: FontWeight.semibold },
	input: { borderRadius: BorderRadius.md, paddingHorizontal: Spacing.md, minHeight: 48, fontSize: FontSize.md },
	multiline: { minHeight: 96, paddingTop: Spacing.sm, textAlignVertical: "top" },
	// Debajo de su etiqueta y pegado a la izquierda (sin esto se estira al ancho del campo).
	switch: { alignSelf: "flex-start" },
	iconSelect: { flexDirection: "row", alignItems: "center", gap: Spacing.sm, borderRadius: BorderRadius.md, paddingHorizontal: Spacing.md, minHeight: 48 },
	iconName: { flex: 1, fontSize: FontSize.md },
	picker: { width: "100%", maxWidth: 420, maxHeight: "80%", borderRadius: BorderRadius.xl, borderWidth: 1, padding: Spacing.md, gap: Spacing.md },
	iconGrid: { flexDirection: "row", flexWrap: "wrap", gap: Spacing.sm, justifyContent: "center" },
	iconCell: { width: 64, height: 64, borderWidth: 1, borderRadius: BorderRadius.md, alignItems: "center", justifyContent: "center" },
	hint: { fontSize: FontSize.sm },
	chips: { flexDirection: "row", flexWrap: "wrap", gap: Spacing.sm },
	chip: { borderWidth: 1, borderRadius: BorderRadius.md, paddingVertical: 8, paddingHorizontal: Spacing.md },
	chipText: { fontSize: FontSize.md, fontWeight: FontWeight.medium },
	error: { fontSize: FontSize.md, fontWeight: FontWeight.medium },
	buttons: { flexDirection: "row", gap: Spacing.sm, paddingTop: Spacing.xs },
	flex: { flex: 1 },
});
