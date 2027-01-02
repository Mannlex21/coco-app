import { StickyFooter } from "@coco/shared/components/StickyFooter";
import { SoftKeyboardAvoidingView } from "@coco/shared/components/SoftKeyboardAvoidingView";
import { useFormErrors } from "@coco/shared/hooks/useFormErrors";
import { parseAmount } from "@coco/shared/utils/numberInput";
import { FormColumns, FormBlock } from "@coco/shared/components/FormColumns";
import { useToast } from "@coco/shared/providers/ToastContext";
import { usePermission } from "@coco/shared/hooks/useStaffAccess";
import { useState, useEffect } from "react";
import { FormScrollView } from "@coco/shared/components/FormScrollView";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useTheme } from "@coco/shared/hooks/useTheme";
import { useNavigation, useRoute } from "@react-navigation/native";
import { StyleSheet, TouchableOpacity, View } from "react-native";
import { Text } from "@coco/shared/components/Typography";
import { FontSize, BorderRadius, FontWeight } from "@coco/shared/config/theme";
import { InputField } from "@coco/shared/components";
import { useFormKeys } from "@coco/shared/hooks/useFormKeys";
import { ImageField } from "@/screens/Catalog/components/ImageField";
import { examplesFor } from "@coco/shared/utils/categoryExamples";
import { useAppStore } from "@coco/shared/hooks/useAppStore";
import { SettingList, SettingSheet } from "@/components/SettingList";
import { ScreenHeader, saveBarButtonStyle } from "@coco/shared/components";
import type { VariantRow } from "../productOptionsForm";

interface RouteParams {
	// Pasamos la variante completa si es edición (o solo su id, si es nueva sobre un producto existente).
	variant?: VariantRow;
	// Se llama con la variante armada (alta o edición, todavía sin guardar en la base).
	onVariantSaved?: (variant: VariantRow) => void;
	/** De qué cantidad es el precio en productos por peso o medida ("1 kg"). */
	priceUnit?: string;
}

export const VariantForm = () => {
	const examples = examplesFor(useAppStore((s) => s.activeBusiness?.category));
	const navigation = useNavigation<any>();
	const route = useRoute();
	const insets = useSafeAreaInsets();
	const { showToast } = useToast();
	const validation = useFormErrors();
	const keys = useFormKeys();
	const [errors, setErrors] = useState<{ name?: string; price?: string }>({});

	const params = (route.params as RouteParams) || {};
	const { variant } = params;
	const canEditPrices = usePermission("prices_edit") || !variant;

	const { colors } = useTheme();

	const borderColor = colors.borderLight;
	const bgApp = colors.backgroundLight;

	const [form, setForm] = useState({
		name: "",
		price: "",
		stock: "",
		isAvailable: true,
		imageUrl: undefined as string | undefined,
	});

	useEffect(() => {
		if (variant) {
			setForm({
				name: variant.name,
				price: variant.price,
				stock: variant.stock,
				isAvailable: variant.isAvailable,
				imageUrl: variant.imageUrl,
			});
		}
	}, [variant]);

	const [sheet, setSheet] = useState<"photo" | "stock" | null>(null);

	const handleSave = () => {
		const price = parseAmount(form.price) || 0;
		const found: { name?: string; price?: string } = {};
		if (!form.name.trim()) found.name = "Escribe el nombre de la variante";
		if (form.price.trim() && !(parseAmount(form.price) >= 0)) found.price = "Escribe un precio válido";
		setErrors(found);
		if (!validation.report(found)) return;

		const saved: VariantRow = {
			id: variant?.id,
			name: form.name.trim(),
			price: form.price,
			stock: form.stock,
			isAvailable: form.isAvailable,
			imageUrl: form.imageUrl,
		};
		params.onVariantSaved?.(saved);
		showToast("Variante guardada");
		navigation.goBack();
	};

	return (
		<SoftKeyboardAvoidingView style={{ flex: 1, backgroundColor: bgApp }}>
			<ScreenHeader
				title={variant ? "Editar variante" : "Nueva variante"}
				onBack={() => navigation.goBack()}
				fontSizeTitle={FontSize.xl}
			/>
			<FormScrollView
				ref={validation.scrollRef as any}
				style={{ flex: 1 }}
				contentContainerStyle={styles.scrollContent}
				keyboardShouldPersistTaps="handled"
				showsVerticalScrollIndicator={false}
			>
				<FormColumns>
				<FormBlock>
				<View ref={validation.field("name")} collapsable={false}>
					<InputField
						label="Nombre de la variante"
						maxLength={30}
						placeholder={`Ej. ${examples.variant}`}
						value={form.name}
						onChangeText={(val) => {
							setForm({ ...form, name: val });
							if (errors.name) setErrors((e) => ({ ...e, name: undefined }));
						}}
						error={errors.name}
						{...keys.next(0)}
					/>
				</View>
				</FormBlock>

				<FormBlock>
				<View ref={validation.field("price")} collapsable={false}>
					<InputField money
						label={params.priceUnit ? `Precio por ${params.priceUnit} (opcional)` : "Precio (opcional)"}
						placeholder="El del producto"
						value={form.price}
						editable={canEditPrices}
						onChangeText={(val) => {
							setForm({ ...form, price: val });
							if (errors.price) setErrors((e) => ({ ...e, price: undefined }));
						}}
						error={errors.price}
						{...keys.last(1, handleSave)}
					/>
				</View>
				</FormBlock>

				<FormBlock side="right">
				<SettingList
					title="Opcional"
					items={[
						{ key: "photo", label: "Foto", value: form.imageUrl ? "Con foto" : "Sin agregar", set: !!form.imageUrl, onPress: () => setSheet("photo") },
						{ key: "stock", label: "Inventario", value: form.stock !== "" ? `${form.stock} piezas` : "Sin control", set: form.stock !== "", onPress: () => setSheet("stock") },
						{ key: "available", label: "Visible para clientes", toggle: { value: form.isAvailable, onChange: (isAvailable) => setForm((f) => ({ ...f, isAvailable })) } },
					]}
				/>
				</FormBlock>

				</FormColumns>
			</FormScrollView>

			<StickyFooter notice={validation.notice}
				style={[
					styles.bottomContainer,
					{ borderTopColor: borderColor, backgroundColor: bgApp },
				]}
			>
				<TouchableOpacity
					style={[
						styles.saveBtn,
						saveBarButtonStyle,
						{
							backgroundColor: colors.businessBg,
							marginBottom: Math.max(insets.bottom, 12),
						},
					]}
					onPress={handleSave}
				>
					<Text style={[styles.saveBtnText, { color: colors.textOnPrimary }]}>
						{variant ? "Guardar cambios" : "Crear variante"}
					</Text>
				</TouchableOpacity>
			</StickyFooter>
			<SettingSheet visible={sheet === "photo"} title="Foto" onClose={() => setSheet(null)}>
				<ImageField
					label="Foto (opcional)"
					uri={form.imageUrl}
					onPick={(imageUrl) => setForm((f) => ({ ...f, imageUrl }))}
					onRemove={() => setForm((f) => ({ ...f, imageUrl: undefined }))}
				/>
			</SettingSheet>
			<SettingSheet
				visible={sheet === "stock"}
				title="Inventario"
				hint="Cuando llegue a 0 se marca como agotada."
				onClose={() => setSheet(null)}
				onRemove={form.stock !== "" ? () => setForm((f) => ({ ...f, stock: "" })) : undefined}
			>
				<InputField
					label="Piezas disponibles"
					placeholder="Sin control"
					value={form.stock}
					onChangeText={(val) => setForm((f) => ({ ...f, stock: val.replace(/\D/g, "") }))}
					keyboardType="number-pad"
					maxLength={6}
				/>
			</SettingSheet>
		</SoftKeyboardAvoidingView>
	);
};

const styles = StyleSheet.create({
	scrollContent: { paddingHorizontal: 16, paddingTop: 16, paddingBottom: 20 },
	bottomContainer: { padding: 16, borderTopWidth: 1 },
	saveBtn: {
		padding: 16,
		borderRadius: BorderRadius.md,
		alignItems: "center",
		justifyContent: "center",
		minHeight: 56,
	},
	saveBtnText: { fontWeight: FontWeight.bold, fontSize: 16 },
});
