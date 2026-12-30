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
import { InputField, ToggleField } from "@coco/shared/components";
import { useFormKeys } from "@coco/shared/hooks/useFormKeys";
import { ImageField } from "@/screens/Catalog/components/ImageField";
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
				<FormBlock title="Datos básicos" weight={1.1}>
				<View ref={validation.field("name")} collapsable={false}>
					<InputField
						label="Nombre de la variante"
						maxLength={30}
						placeholder="Ej. 250 g, Mediana, Roja"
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

				<FormBlock title="Imagen" weight={1.9}>
				<ImageField
					label="Foto de la variante (opcional)"
					uri={form.imageUrl}
					onPick={(imageUrl) => setForm((f) => ({ ...f, imageUrl }))}
					onRemove={() => setForm((f) => ({ ...f, imageUrl: undefined }))}
				/>
				</FormBlock>

				<FormBlock title="Precio" weight={1.1}>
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
						{...keys.next(1)}
					/>
				</View>
				</FormBlock>

				<FormBlock title="Inventario" weight={1.1}>
				<InputField
					label="Inventario (opcional)"
					placeholder="Sin control"
					value={form.stock}
					onChangeText={(val) => setForm({ ...form, stock: val.replace(/\D/g, "") })}
					keyboardType="number-pad"
					maxLength={6}
					{...keys.last(2, handleSave)}
				/>
				</FormBlock>

				<FormBlock title="Estado" weight={1}>
				<ToggleField
					label="Disponibilidad"
					activeDescription="Los clientes pueden elegir esta variante"
					inactiveDescription="Variante oculta"
					value={form.isAvailable}
					onValueChange={(val) => setForm({ ...form, isAvailable: val })}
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
