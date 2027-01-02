import { Chip } from "@coco/shared/components/Chip";
import { useAppStore } from "@coco/shared/hooks/useAppStore";
import { examplesFor } from "@coco/shared/utils/categoryExamples";
import { decimalInput } from "@coco/shared/utils/numberInput";
import { StyleSheet, TouchableOpacity, View } from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { Text } from "@coco/shared/components/Typography";
import { InputField } from "@coco/shared/components";
import { BorderRadius, FontSize, FontWeight, Spacing } from "@coco/shared/config/theme";
import { SALE_UNITS, amountLabel } from "@coco/shared/core/productOptions";
import { useTheme } from "@coco/shared/hooks/useTheme";
import { PhotoPicker, pickSquarePhoto } from "@/screens/Catalog/components/PhotoPicker";
import type { OptionsForm } from "../productOptionsForm";
import { priceUnitLabel } from "../productOptionsForm";

/** Cada parte se edita en su propia hoja. */
export type OptionsPart = "unit" | "tiers" | "lead" | "file";

interface Props {
	part: OptionsPart;
	value: OptionsForm;
	onChange: (next: OptionsForm) => void;
	disabled?: boolean;
	canEditPrices: boolean;
}

const DEFAULT_STEP = { piece: "1", kg: "0.25", m: "0.5", l: "1" } as const;
const MAX_TIERS = 3;
const MAX_EXTRA_PHOTOS = 4;
const ATTACHMENT_IDEAS = ["Diseño", "Foto", "Documento a imprimir"];
const integer = (t: string) => t.replace(/\D/g, "");

/** Venta por unidad, mayoreo, encargo y archivo adjunto (solo productos). Las variantes van aparte, en el formulario. */
export const ProductOptionsFields = ({ part, value, onChange, disabled, canEditPrices }: Props) => {
	const { colors } = useTheme();
	const set = (patch: Partial<OptionsForm>) => onChange({ ...value, ...patch });
	const step = amountLabel(value.saleUnit, Number(value.unitStep) || 0);
	const priceUnit = priceUnitLabel(value.saleUnit, Number(value.unitStep) || 0);

	const chip = (label: string, active: boolean, onPress: () => void) => (
		<Chip key={label} label={label} active={active} onPress={onPress} disabled={disabled} />
	);
	const title = (text: string) => <Text style={[styles.title, { color: colors.textSecondaryLight }]}>{text}</Text>;
	const hint = (text: string) => <Text style={[styles.hint, { color: colors.textSecondaryLight }]}>{text}</Text>;

	return (
		<View>
			{part === "unit" && (
			<>
			{title("Se vende por")}
			<View style={styles.row}>
				{SALE_UNITS.map((u) => chip(u.label, value.saleUnit === u.value, () => set({ saleUnit: u.value, unitStep: DEFAULT_STEP[u.value] })))}
			</View>
			{value.saleUnit !== "piece" && (
				<>
					<InputField
						label={`Se pide de ${value.unitStep || "…"} en ${value.unitStep || "…"} ${value.saleUnit}`}
						placeholder="Ej. 0.25"
						value={value.unitStep}
						onChangeText={(t) => set({ unitStep: decimalInput(t, 3, 3) })}
						keyboardType="decimal-pad"
						maxLength={7}
						editable={!disabled}
					/>
					{hint(`El precio es por ${priceUnit || "paso"}; el inventario y el máximo se cuentan en porciones de ${step || "un paso"}.`)}
				</>
			)}

			</>
			)}

			{part === "tiers" && (
			<>
			{value.tiers.map((tier, i) => (
				<View key={i} style={styles.line}>
					<View style={styles.flex}>
						<InputField
							label={value.saleUnit === "piece" ? "Desde (piezas)" : `Desde (veces ${step})`}
							value={tier.min}
							onChangeText={(t) => set({ tiers: value.tiers.map((x, j) => (j === i ? { ...x, min: integer(t) } : x)) })}
							keyboardType="number-pad"
							maxLength={4}
							editable={!disabled && canEditPrices}
						/>
					</View>
					<View style={styles.flex}>
						<InputField money
							label={value.saleUnit === "piece" ? "Precio c/u" : `Precio por ${priceUnit}`}
							value={tier.price}
							onChangeText={(t) => set({ tiers: value.tiers.map((x, j) => (j === i ? { ...x, price: t } : x)) })}
							editable={!disabled && canEditPrices}
						/>
					</View>
					{canEditPrices && (
						<TouchableOpacity onPress={() => set({ tiers: value.tiers.filter((_, j) => j !== i) })} hitSlop={8} accessibilityLabel="Quitar escalón">
							<Ionicons name="trash-outline" size={22} color={colors.error} />
						</TouchableOpacity>
					)}
				</View>
			))}
			{canEditPrices && value.tiers.length < MAX_TIERS && (
				<View style={styles.row}>{chip("+ Agregar precio por mayoreo", false, () => set({ tiers: [...value.tiers, { min: "", price: "" }] }))}</View>
			)}

			</>
			)}

			{part === "lead" && (
			<InputField
				label="Horas de anticipación"
				placeholder="Vacío = se entrega al momento. Ej. 48"
				value={value.leadTimeHours}
				onChangeText={(t) => set({ leadTimeHours: integer(t) })}
				keyboardType="number-pad"
				maxLength={3}
				editable={!disabled}
			/>
			)}

			{part === "file" && (
			<>
			{title("El cliente debe adjuntar")}
			<View style={styles.row}>
				{chip("Nada", !value.asksFile, () => set({ asksFile: false }))}
				{chip("Un archivo (PDF o imagen)", value.asksFile, () => set({ asksFile: true }))}
			</View>
			{value.asksFile && (
				<>
					<InputField
						label="¿Qué le pides?"
						placeholder={`Ej. ${examplesFor(useAppStore.getState().activeBusiness?.category).attachment}`}
						value={value.attachmentLabel}
						onChangeText={(t) => set({ attachmentLabel: t })}
						maxLength={60}
						editable={!disabled}
					/>
					<View style={styles.row}>
						{ATTACHMENT_IDEAS.map((idea) => (
							<View key={idea}>{chip(idea, value.attachmentLabel === idea, () => set({ attachmentLabel: idea }))}</View>
						))}
					</View>
					{title("¿Es obligatorio?")}
					<View style={styles.row}>
						{chip("Sí", value.attachmentRequired, () => set({ attachmentRequired: true }))}
						{chip("No", !value.attachmentRequired, () => set({ attachmentRequired: false }))}
					</View>
					{title("¿Cómo se cuenta la cantidad?")}
					<View style={styles.row}>
						{chip("La elige el cliente", value.attachmentCount === "manual", () => set({ attachmentCount: "manual" }))}
						{chip("Por archivo (fotos)", value.attachmentCount === "file", () => set({ attachmentCount: "file" }))}
						{chip("Por página (documentos)", value.attachmentCount === "page", () => set({ attachmentCount: "page" }))}
					</View>
				</>
			)}
			</>
			)}
		</View>
	);
};

/** Fotos adicionales del producto: van justo debajo de la foto principal. */
export const ExtraPhotosField = ({ photos, onChange, disabled }: { photos: string[]; onChange: (photos: string[]) => void; disabled?: boolean }) => {
	const { colors } = useTheme();
	return (
		<>
			<Text style={[styles.title, { color: colors.textSecondaryLight }]}>{`Más fotos (hasta ${MAX_EXTRA_PHOTOS})`}</Text>
			<View style={styles.row}>
				{photos.map((uri, i) => (
					<PhotoPicker
						key={uri}
						uri={uri}
						disabled={disabled}
						onPick={(next) => onChange(photos.map((x, j) => (j === i ? next : x)))}
						onRemove={() => onChange(photos.filter((_, j) => j !== i))}
					/>
				))}
				{photos.length < MAX_EXTRA_PHOTOS && (
					<TouchableOpacity
						style={[styles.add, { borderColor: colors.borderLight }]}
						disabled={disabled}
						onPress={async () => {
							const uri = await pickSquarePhoto();
							if (uri) onChange([...photos, uri]);
						}}
						accessibilityLabel="Agregar otra foto"
					>
						<Ionicons name="add" size={24} color={colors.textSecondaryLight} />
					</TouchableOpacity>
				)}
			</View>
		</>
	);
};

const styles = StyleSheet.create({
	title: { fontSize: FontSize.sm, fontWeight: FontWeight.semibold, marginHorizontal: 5, marginTop: 10, marginBottom: 8 },
	hint: { fontSize: FontSize.xs, marginHorizontal: 5, marginBottom: 5 },
	row: { flexDirection: "row", flexWrap: "wrap", gap: Spacing.sm, marginHorizontal: 5, marginBottom: 5 },
	line: { flexDirection: "row", alignItems: "center", gap: Spacing.sm },
	flex: { flex: 1 },
	add: { width: 72, height: 72, borderRadius: BorderRadius.md, borderWidth: 1, borderStyle: "dashed", alignItems: "center", justifyContent: "center" },
});
