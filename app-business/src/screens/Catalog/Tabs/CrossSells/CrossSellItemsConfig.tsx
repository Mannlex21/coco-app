import { StickyFooter } from "@coco/shared/components/StickyFooter";
import { SoftKeyboardAvoidingView } from "@coco/shared/components/SoftKeyboardAvoidingView";
import { FieldError } from "@coco/shared/components/FieldError";
import { useFormErrors } from "@coco/shared/hooks/useFormErrors";
import { decimalInput, MONEY_INPUT_LENGTH } from "@coco/shared/utils/numberInput";
import React, { useState, useMemo } from "react";
import {
	View,
	StyleSheet,
} from "react-native";
import { Text } from "@coco/shared/components/Typography";
import { useNavigation, useRoute } from "@react-navigation/native";
import { useTheme } from "@coco/shared/hooks/useTheme";
import { useProductStore } from "@coco/shared/hooks";
import { FontSize, FontWeight, Spacing } from "@coco/shared/config/theme";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import {
	ScreenHeader,
	PrimaryButton,
	saveBarButtonStyle,
	CustomDropdown,
	InputField,
} from "@coco/shared/components";
import { useFormKeys } from "@coco/shared/hooks/useFormKeys";
import { FormColumns, ColumnBreak } from "@coco/shared/components/FormColumns";
import { FormGroupLabel } from "@coco/shared/components/FormHeadings";

export const CrossSellItemsConfig = () => {
	const navigation = useNavigation<any>();
	const route = useRoute<any>();
	const { colors } = useTheme();
	const insets = useSafeAreaInsets();
	const validation = useFormErrors();
	const keys = useFormKeys();

	const {
		onSaveConfig,
		alreadySelectedProductIds = [],
		originProductId,
		// Si viene, se edita el precio de una sugerencia ya agregada (el producto no se puede cambiar).
		editingItem,
	} = route.params || {};
	const isEditing = !!editingItem;

	const allStoreProducts = useProductStore((state) => state.products || []);

	const [selectedProductId, setSelectedProductId] = useState<string | null>(
		editingItem?.id ?? null,
	);
	const [overridePrice, setOverridePrice] = useState(
		editingItem?.override_price != null ? String(editingItem.override_price) : "",
	);

	const productOptions = useMemo(() => {
		return allStoreProducts
			.filter((p) => p.id !== originProductId)
			.filter((p) => {
				return !alreadySelectedProductIds.includes(p.id);
			})
			.map((prod) => ({
				label: prod.name,
				value: prod.id,
			}));
	}, [allStoreProducts, originProductId, alreadySelectedProductIds]);
	// Buscamos el producto seleccionado para obtener su precio original
	const selectedProductInfo = useMemo(() => {
		if (!selectedProductId) return null;
		return allStoreProducts.find((p) => p.id === selectedProductId);
	}, [selectedProductId, allStoreProducts]);

	const handlePriceChange = (text: string) => {
		setOverridePrice(decimalInput(text));
	};

	const { errorOf, validate } = validation.check({ product: !selectedProductId && "Selecciona un producto" });

	const handleFinish = () => {
		if (!validate()) return;
		if (!selectedProductId) return;

		// 1. Limpiamos espacios en blanco
		const trimmedPrice = overridePrice.trim();

		// 2. Evaluamos si el string no está vacío y si es un número válido
		const parsedPrice =
			trimmedPrice == "" ? null : Number.parseFloat(trimmedPrice);

		// 3. Verificamos que no sea un NaN por accidente
		const finalOverridePrice = Number.isNaN(parsedPrice)
			? null
			: parsedPrice;

		if (selectedProductInfo && onSaveConfig) {
			onSaveConfig({
				id: selectedProductInfo.id,
				name: selectedProductInfo.name,
				price: selectedProductInfo.price,
				override_price: finalOverridePrice,
			});
		}

		navigation.goBack();
	};

	const isPriceEditable = !!selectedProductId;

	return (
		<SoftKeyboardAvoidingView style={{ flex: 1, backgroundColor: colors.backgroundLight }}>
			<ScreenHeader
				title={isEditing ? "Editar sugerencia" : "Agregar sugerencia"}
				onBack={() => navigation.goBack()}
				fontSizeTitle={FontSize.xl}
			/>

			<View style={styles.content}>
				<FormColumns>
				<Text
					style={[
						styles.headerSub,
						{ color: colors.textSecondaryLight },
					]}
				>
					Selecciona un producto y asígnale un precio especial de
					venta cruzada si lo deseas.
				</Text>

				{/* Dropdown de productos */}
				<View style={styles.inputContainer}>
					<FormGroupLabel style={{ marginBottom: 8, marginTop: 10 }}>
						Producto Sugerido
					</FormGroupLabel>
					{isEditing ? (
						<Text style={[styles.priceText, { color: colors.textPrimaryLight }]}>
							{selectedProductInfo?.name ?? editingItem.name}
						</Text>
					) : (
						<CustomDropdown
							placeholder="Selecciona un producto..."
							options={productOptions}
							value={selectedProductId}
							onChange={(val) => {
								setSelectedProductId(val);
								if (!val) setOverridePrice("");
							}}
							colors={colors}
						/>
					)}
					<FieldError flush message={errorOf("product")} />
				</View>

				<View style={styles.fieldWrapper}>
					<InputField money
						label="Precio Original"
						value={
							selectedProductInfo?.price != null
								? `$${Number(selectedProductInfo.price).toFixed(2)}`
								: ""
						}
						placeholder="Selecciona un producto"
						editable={false}
						showLabel={true}
					/>
				</View>

				<View style={styles.fieldWrapper}>
					<InputField money
						label="Precio Modificado (Opcional)"
						placeholder={
							isPriceEditable ? "0.00" : "Selecciona un producto"
						}
						value={overridePrice}
						onChangeText={handlePriceChange}
						keyboardType="decimal-pad"
						maxLength={MONEY_INPUT_LENGTH}
						editable={isPriceEditable}
						showLabel={true}
						{...keys.last(0, handleFinish)}
					/>
				</View>
				<ColumnBreak />
				</FormColumns>
			</View>

			<StickyFooter notice={validation.notice}
				style={[
					styles.bottomContainer,
					{
						borderTopColor: colors.borderLight,
						backgroundColor: colors.backgroundLight,
					},
				]}
			>
				<PrimaryButton
					title={isEditing ? "Listo" : "Agregar"}
					style={saveBarButtonStyle}
					onPress={handleFinish}
					marginBottom={
						Math.max(insets.bottom, Spacing.md)
					}
				/>
			</StickyFooter>
		</SoftKeyboardAvoidingView>
	);
};

const styles = StyleSheet.create({
	content: {
		paddingHorizontal: Spacing.md,
		paddingTop: Spacing.sm,
		flex: 1,
	},
	headerSub: {
		fontSize: FontSize.md,
		marginBottom: Spacing.lg,
	},
	inputContainer: {
		marginBottom: Spacing.lg,
		marginHorizontal: 5, // Para alinearse con el margen de 5 que tiene el InputField
	},
	fieldWrapper: {
		marginBottom: Spacing.lg,
	},
	label: {
		fontSize: FontSize.md,
		fontWeight: FontWeight.bold,
		marginBottom: 8,
		marginTop: 10,
	},
	priceText: {
		fontSize: FontSize.md,
		fontWeight: FontWeight.medium,
		paddingHorizontal: Spacing.sm,
		paddingVertical: 4,
	},
	bottomContainer: {
		padding: Spacing.md,
		borderTopWidth: 1,
	},
});
