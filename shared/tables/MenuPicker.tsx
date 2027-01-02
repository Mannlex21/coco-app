import { useState, type ReactNode } from "react";
import { examplesFor } from "@coco/shared/utils/categoryExamples";
import { ActivityIndicator, ScrollView, StyleSheet, TouchableOpacity, View } from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { AnimatedModal } from "@coco/shared/components/AnimatedModal";
import { Chip } from "@coco/shared/components/Chip";
import { InputField } from "@coco/shared/components/InputField";
import { OptionRow } from "@coco/shared/components/OptionRow";
import { SheetActions } from "@coco/shared/components/SheetActions";
import { Stepper } from "@coco/shared/components/Stepper";
import { Text } from "@coco/shared/components/Typography";
import { FormGroupLabel } from "@coco/shared/components/FormHeadings";
import { BorderRadius, FontSize, FontWeight, Spacing } from "@coco/shared/config/theme";
import type { Business } from "@coco/shared/core/entities";
import { isVariantOrderable, tierPrice, variantLabel } from "@coco/shared/core/productOptions";
import { useTheme } from "@coco/shared/hooks/useTheme";
import { isOrderable, useBusinessCatalog, type CatalogProduct } from "@coco/shared/storefront/useBusinessCatalog";
import { useProductSelection } from "@coco/shared/storefront/useProductSelection";
import { ProductRow } from "@coco/shared/storefront/ProductRow";
import { money, type Line } from "./logic";

/** Sin un máximo propio del producto, el de la plataforma lo valida la base. */
const DEFAULT_MAX = 99;

/** En mesa no hay encargos, servicios ni archivos obligatorios. */
// «Obligatorio» viene activado por defecto: solo cuenta si el producto pide un archivo.
const fitsTable = (p: CatalogProduct) => p.kind === "product" && !p.leadTimeHours && !(p.attachmentKind && p.attachmentRequired);

/** Con extras o variantes hay que elegir; si no, el «+» agrega de una vez. */
const needsChoice = (p: CatalogProduct) => p.groups.length > 0 || p.variants.length > 0;

interface Props {
	business: Pick<Business, "id" | "timezone"> & Partial<Pick<Business, "category">>;
	/** Unidades ya puestas por producto, para el contador de cada renglón. */
	counts: Record<string, number>;
	onAdd: (line: Line) => void;
	columns?: number;
	header?: ReactNode;
	/** Tarjetas con foto y descripción, como las ve un cliente; el mesero usa la lista compacta. */
	cards?: boolean;
}

/** Menú para tomar la orden de una mesa: lo usan el mesero y el cliente desde el QR. */
export const MenuPicker = ({ business, counts, onAdd, columns = 1, header, cards }: Props) => {
	const { colors } = useTheme();
	const { sections, loading, error, refetch } = useBusinessCatalog(business);
	const [sectionId, setSectionId] = useState<string | null>(null);
	const [choosing, setChoosing] = useState<CatalogProduct | null>(null);

	const shown = sections
		.map((s) => ({ ...s, products: s.products.filter(fitsTable) }))
		.filter((s) => s.products.length > 0);
	const section = shown.find((s) => s.id === sectionId) ?? shown[0];

	const add = (p: CatalogProduct) =>
		onAdd({
			productId: p.id,
			variantId: null,
			name: p.name,
			note: "",
			modifiers: [],
			quantity: 1,
			unitPrice: tierPrice(p.price, p.priceTiers, (counts[p.id] ?? 0) + 1),
			max: p.maxPerOrder ?? DEFAULT_MAX,
		});

	if (loading && !sections.length) return <ActivityIndicator style={styles.state} color={colors.textSecondaryLight} />;
	if (error || !section) {
		return (
			<View style={styles.state}>
				<Text style={{ color: colors.textSecondaryLight, textAlign: "center" }}>{error ?? "No hay productos para pedir en mesa."}</Text>
				{!!error && <Chip label="Reintentar" onPress={refetch} />}
			</View>
		);
	}

	return (
		<View style={styles.flex}>
			{header}
			{shown.length > 1 && (
				<ScrollView horizontal showsHorizontalScrollIndicator={false} style={styles.tabs} contentContainerStyle={styles.tabsContent}>
					{shown.map((s) => (
						<Chip key={s.id} label={s.name} active={s.id === section.id} onPress={() => setSectionId(s.id)} />
					))}
				</ScrollView>
			)}
			<ScrollView style={styles.flex} contentContainerStyle={styles.list} keyboardShouldPersistTaps="handled">
				{section.products.map((p) => {
					const ok = isOrderable(p);
					const count = counts[p.id] ?? 0;
					const pick = () => ok && (needsChoice(p) ? setChoosing(p) : add(p));
					if (cards) {
						return (
							<View key={p.id} style={{ width: `${100 / columns}%`, padding: Spacing.xs }}>
								<ProductRow inCell product={p} blocked={ok ? null : "Agotado"} onOpen={pick} onAdd={pick} />
							</View>
						);
					}
					return (
						<View key={p.id} style={{ width: `${100 / columns}%`, padding: Spacing.xs }}>
							<TouchableOpacity
								style={[styles.row, { backgroundColor: colors.surfaceLight, borderColor: colors.borderLight }, !ok && styles.off]}
								disabled={!ok}
								onPress={pick}
								accessibilityRole="button"
								accessibilityLabel={`Agregar ${p.name}`}
							>
								<View style={styles.flex}>
									<Text style={[styles.name, { color: colors.textPrimaryLight }]} numberOfLines={2}>{p.name}</Text>
									<Text style={{ color: colors.textSecondaryLight }}>
										{ok ? money(p.price) : "Agotado"}
									</Text>
								</View>
								{count > 0 && <Text style={[styles.count, { color: colors.textPrimaryLight }]}>{count}×</Text>}
								<Ionicons name="add-circle" size={32} color={colors.textPrimaryLight} />
							</TouchableOpacity>
						</View>
					);
				})}
			</ScrollView>
			<AnimatedModal visible={!!choosing} onRequestClose={() => setChoosing(null)} variant="sheet">
				{choosing ? (
					<ProductOptions category={business.category}
						key={choosing.id}
						product={choosing}
						onClose={() => setChoosing(null)}
						onAdd={(line) => {
							setChoosing(null);
							onAdd(line);
						}}
					/>
				) : null}
			</AnimatedModal>
		</View>
	);
};

const ProductOptions = ({ product, category, onClose, onAdd }: { product: CatalogProduct; category?: string; onClose: () => void; onAdd: (line: Line) => void }) => {
	const { colors } = useTheme();
	const selection = useProductSelection(product);
	const [quantity, setQuantity] = useState(1);
	const [tried, setTried] = useState(false);
	const max = product.maxPerOrder ?? DEFAULT_MAX;
	const variant = selection.variant;
	const unit =
		(variant?.price ?? tierPrice(product.price, product.priceTiers, quantity)) + selection.modifiers.reduce((s, m) => s + m.price, 0);
	const problem = selection.variantProblem ?? (selection.missing ? `Elige una opción en «${selection.missing.name}»` : null);

	const confirm = () => {
		if (problem) return setTried(true);
		onAdd({
			productId: product.id,
			variantId: variant?.id ?? null,
			name: variant ? `${product.name} · ${variantLabel(variant)}` : product.name,
			note: selection.note.trim(),
			modifiers: selection.modifiers.map((m) => ({ name: m.name, groupId: m.groupId!, price: m.price })),
			quantity,
			unitPrice: unit,
			max,
		});
	};

	return (
		<View style={[styles.sheet, { backgroundColor: colors.surfaceLight }]}>
			<Text style={[styles.title, { color: colors.textPrimaryLight }]}>{product.name}</Text>
			<ScrollView style={styles.sheetBody} contentContainerStyle={styles.sheetContent} keyboardShouldPersistTaps="handled">
				{(product.variants.length > 0 ? product.variantNames : []).map((name, index) => (
					<View key={name} style={styles.group}>
						<FormGroupLabel>{name}</FormGroupLabel>
						<View style={styles.chips}>
							{[...new Set(product.variants.map((v) => (index === 0 ? v.value1 : v.value2)))]
								.filter((v): v is string => !!v)
								.map((value) => (
									<Chip
										key={value}
										label={value}
										active={selection.values[index] === value}
										disabled={!product.variants.some((v) => (index === 0 ? v.value1 : v.value2) === value && isVariantOrderable(v))}
										onPress={() => selection.setValue(index, value)}
									/>
								))}
						</View>
					</View>
				))}
				{product.groups.map((g) => (
					<View key={g.id} style={styles.group}>
						<FormGroupLabel>{`${g.name}${g.minSelectable > 0 ? " · Obligatorio" : ""}${g.maxSelectable > 1 ? ` · hasta ${g.maxSelectable}` : ""}`}</FormGroupLabel>
						{g.choices.map((c) => (
							<OptionRow
								key={c.id}
								type={g.maxSelectable === 1 ? "radio" : "check"}
								label={c.name}
								trailing={c.extraPrice ? `+${money(c.extraPrice)}` : undefined}
								selected={(selection.picked[g.id] ?? []).includes(c.id)}
								onPress={() => selection.toggle(g.id, c.id, g.maxSelectable)}
							/>
						))}
					</View>
				))}
				<InputField label="Nota para cocina" value={selection.note} onChangeText={selection.setNote} placeholder={`Ej. ${examplesFor(category).note}`} maxLength={200} flush />
				<View style={styles.quantity}>
					<Text style={{ color: colors.textPrimaryLight, fontWeight: FontWeight.semibold }}>Cantidad</Text>
					<Stepper
						value={quantity}
						onMinus={() => setQuantity(quantity - 1)}
						onPlus={() => setQuantity(quantity + 1)}
						minusDisabled={quantity <= 1}
						plusDisabled={quantity >= max}
					/>
				</View>
			</ScrollView>
			{tried && !!problem && <Text style={{ color: colors.error }}>{problem}</Text>}
			<SheetActions onCancel={onClose} confirmTitle={`Agregar ${money(unit * quantity)}`} onConfirm={confirm} />
		</View>
	);
};

const styles = StyleSheet.create({
	flex: { flex: 1 },
	state: { padding: Spacing.xl, alignItems: "center", gap: Spacing.md },
	tabs: { flexGrow: 0 },
	tabsContent: { gap: Spacing.sm, paddingHorizontal: Spacing.md, paddingVertical: Spacing.sm },
	list: { flexDirection: "row", flexWrap: "wrap", paddingHorizontal: Spacing.sm, paddingBottom: Spacing.xl },
	row: { flexDirection: "row", alignItems: "center", gap: Spacing.sm, borderWidth: 1, borderRadius: BorderRadius.lg, padding: Spacing.md, minHeight: 68 },
	off: { opacity: 0.5 },
	name: { fontSize: FontSize.md, fontWeight: FontWeight.semibold },
	count: { fontSize: FontSize.md, fontWeight: FontWeight.bold },
	sheet: { flexShrink: 1, borderTopLeftRadius: BorderRadius.xl, borderTopRightRadius: BorderRadius.xl, padding: Spacing.lg, gap: Spacing.sm },
	title: { fontSize: FontSize.lg, fontWeight: FontWeight.bold },
	sheetBody: { flexGrow: 0, flexShrink: 1 },
	sheetContent: { gap: Spacing.md },
	group: { gap: Spacing.sm },
	chips: { flexDirection: "row", flexWrap: "wrap", gap: Spacing.sm },
	quantity: { flexDirection: "row", alignItems: "center", justifyContent: "space-between" },
});
