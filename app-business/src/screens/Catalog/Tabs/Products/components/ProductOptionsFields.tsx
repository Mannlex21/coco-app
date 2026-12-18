import { decimalInput, MONEY_INPUT_LENGTH } from "@coco/shared/utils/numberInput";
import { StyleSheet, TouchableOpacity, View } from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { Text } from "@coco/shared/components/Typography";
import { InputField, ToggleField } from "@coco/shared/components";
import { BorderRadius, FontSize, FontWeight, Spacing } from "@coco/shared/config/theme";
import { SALE_UNITS, amountLabel } from "@coco/shared/core/productOptions";
import { useTheme } from "@coco/shared/hooks/useTheme";
import { PhotoPicker, pickSquarePhoto } from "@/screens/Catalog/components/PhotoPicker";
import { buildVariants, type OptionsForm, type VariantRow } from "../productOptionsForm";

interface Props {
	value: OptionsForm;
	onChange: (next: OptionsForm) => void;
	disabled?: boolean;
	canEditPrices: boolean;
}

const DEFAULT_STEP = { piece: "1", kg: "0.25", m: "0.5", l: "1" } as const;
const MAX_TIERS = 3;
const MAX_EXTRA_PHOTOS = 4;
const ATTACHMENT_IDEAS = ["Receta médica", "Diseño", "Foto", "Documento a imprimir"];
const decimal = (t: string) => decimalInput(t);
const integer = (t: string) => t.replace(/\D/g, "");

/** Venta por unidad, mayoreo, variantes, encargo y archivo adjunto (solo productos). */
export const ProductOptionsFields = ({ value, onChange, disabled, canEditPrices }: Props) => {
	const { colors } = useTheme();
	const set = (patch: Partial<OptionsForm>) => onChange({ ...value, ...patch });
	const step = amountLabel(value.saleUnit, Number(value.unitStep) || 0);
	const variants = value.hasVariants ? buildVariants(value) : [];
	const setVariant = (row: VariantRow, patch: Partial<VariantRow>) =>
		set({ variants: variants.map((v) => (v === row ? { ...v, ...patch } : v)) });
	// La foto se pone por valor del último atributo (el color, si hay dos).
	const photoKey = (v: VariantRow) => v.value2 ?? v.value1;
	const photoValues = [...new Set(variants.map(photoKey))];

	const chip = (label: string, active: boolean, onPress: () => void) => (
		<TouchableOpacity
			key={label}
			onPress={onPress}
			disabled={disabled}
			style={[styles.chip, { borderColor: active ? colors.businessBg : colors.borderLight, backgroundColor: active ? colors.businessBg : colors.surfaceLight }]}
		>
			<Text style={{ color: active ? colors.textOnPrimary : colors.textSecondaryLight }}>{label}</Text>
		</TouchableOpacity>
	);
	const title = (text: string) => <Text style={[styles.title, { color: colors.textSecondaryLight }]}>{text}</Text>;
	const hint = (text: string) => <Text style={[styles.hint, { color: colors.textSecondaryLight }]}>{text}</Text>;

	return (
		<View>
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
					{hint(`El precio y el inventario del producto son por cada ${step || "paso"}.`)}
				</>
			)}

			{title("Mayoreo (opcional)")}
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
						<InputField
							label={value.saleUnit === "piece" ? "Precio c/u" : `Precio por ${step}`}
							value={tier.price}
							onChangeText={(t) => set({ tiers: value.tiers.map((x, j) => (j === i ? { ...x, price: decimal(t) } : x)) })}
							keyboardType="decimal-pad"
							maxLength={MONEY_INPUT_LENGTH}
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

			<ToggleField
				label="Tiene variantes"
				activeDescription="Tallas, colores u otras opciones con su propio inventario"
				inactiveDescription="Un solo tipo"
				value={value.hasVariants}
				onValueChange={(hasVariants) => set({ hasVariants })}
				disabled={disabled}
			/>
			{value.hasVariants && (
				<>
					<View style={styles.line}>
						<View style={styles.name}>
							<InputField label="Atributo 1" value={value.name1} onChangeText={(name1) => set({ name1 })} maxLength={20} editable={!disabled} />
						</View>
						<View style={styles.flex}>
							<InputField label="Valores (con comas)" placeholder="CH, M, G" value={value.values1} onChangeText={(values1) => set({ values1 })} editable={!disabled} />
						</View>
					</View>
					<View style={styles.line}>
						<View style={styles.name}>
							<InputField label="Atributo 2" value={value.name2} onChangeText={(name2) => set({ name2 })} maxLength={20} editable={!disabled} />
						</View>
						<View style={styles.flex}>
							<InputField label="Valores (opcional)" placeholder="Rojo, Azul" value={value.values2} onChangeText={(values2) => set({ values2 })} editable={!disabled} />
						</View>
					</View>
					{variants.map((v) => (
						<View key={`${v.value1}|${v.value2}`} style={[styles.variant, { borderColor: colors.borderLight }]}>
							<View style={styles.variantHead}>
								<Text style={{ flex: 1, color: colors.textPrimaryLight, fontWeight: FontWeight.semibold }}>
									{[v.value1, v.value2].filter(Boolean).join(" · ")}
								</Text>
								{chip(v.isAvailable ? "A la venta" : "Pausada", v.isAvailable, () => setVariant(v, { isAvailable: !v.isAvailable }))}
							</View>
							<View style={styles.line}>
								<View style={styles.flex}>
									<InputField
										label="Precio (opcional)"
										placeholder="El del producto"
										value={v.price}
										onChangeText={(t) => setVariant(v, { price: decimal(t) })}
										keyboardType="decimal-pad"
										maxLength={MONEY_INPUT_LENGTH}
										editable={!disabled && canEditPrices}
									/>
								</View>
								<View style={styles.flex}>
									<InputField
										label="Inventario"
										placeholder="Sin control"
										value={v.stock}
										onChangeText={(t) => setVariant(v, { stock: integer(t) })}
										keyboardType="number-pad"
										maxLength={6}
										editable={!disabled}
									/>
								</View>
							</View>
						</View>
					))}
					{photoValues.length > 0 && (
						<>
							{title("Foto por opción (opcional)")}
							<View style={styles.row}>
								{photoValues.map((key) => {
									const uri = variants.find((v) => photoKey(v) === key)?.imageUrl;
									const apply = (imageUrl?: string) => set({ variants: variants.map((v) => (photoKey(v) === key ? { ...v, imageUrl } : v)) });
									return <PhotoPicker key={key} label={key} uri={uri} disabled={disabled} onPick={apply} onRemove={() => apply(undefined)} />;
								})}
							</View>
						</>
					)}
				</>
			)}

			<InputField
				label="Por encargo: horas de anticipación (opcional)"
				placeholder="Vacío = se entrega al momento. Ej. 48"
				value={value.leadTimeHours}
				onChangeText={(t) => set({ leadTimeHours: integer(t) })}
				keyboardType="number-pad"
				maxLength={3}
				editable={!disabled}
			/>

			{title("El cliente debe adjuntar")}
			<View style={styles.row}>
				{chip("Nada", !value.asksFile, () => set({ asksFile: false }))}
				{chip("Un archivo (PDF o imagen)", value.asksFile, () => set({ asksFile: true }))}
			</View>
			{value.asksFile && (
				<>
					<InputField
						label="¿Qué le pides?"
						placeholder="Ej. Receta médica"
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
	name: { width: 110 },
	chip: { paddingVertical: Spacing.sm, paddingHorizontal: Spacing.md, borderRadius: BorderRadius.md, borderWidth: 1 },
	variant: { borderWidth: 1, borderRadius: BorderRadius.md, padding: Spacing.sm, marginBottom: Spacing.sm },
	variantHead: { flexDirection: "row", alignItems: "center", gap: Spacing.sm },
	add: { width: 72, height: 72, borderRadius: BorderRadius.md, borderWidth: 1, borderStyle: "dashed", alignItems: "center", justifyContent: "center" },
});
