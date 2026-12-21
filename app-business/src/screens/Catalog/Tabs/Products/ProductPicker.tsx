import { SelectionMark } from "@coco/shared/components/OptionRow";
import { SearchInput } from "@coco/shared/components/SearchInput";
import { useState, useEffect } from "react";
import {
	View,
	StyleSheet,
	FlatList,
	TouchableOpacity,
	ActivityIndicator,
} from "react-native";
import { Text } from "@coco/shared/components/Typography";
import { useNavigation, useRoute } from "@react-navigation/native";
import { useTheme } from "@coco/shared/hooks/useTheme";
import { useProduct } from "@coco/shared/hooks/supabase";
import { Product } from "@coco/shared/core/entities/";
import {
	FontSize,
	FontWeight,
	Spacing,
} from "@coco/shared/config/theme";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { ScreenHeader, PrimaryButton, saveBarButtonStyle } from "@coco/shared/components";

export const ProductPicker = () => {
	const navigation = useNavigation<any>();
	const route = useRoute<any>();
	const { colors } = useTheme();
	const insets = useSafeAreaInsets();

	const { alreadySelectedProducts = [], onSelect, kind = "product" } = route.params || {};

	const { products, loadings, fetchProducts, searchTerm, setSearchTerm } =
		useProduct();

	const [selectedProducts, setSelectedProducts] = useState<Product[]>(
		alreadySelectedProducts,
	);

	const textColor = colors.textPrimaryLight;
	const subTextColor = colors.textSecondaryLight;
	const borderColor = colors.borderLight;
	const bgApp = colors.backgroundLight;

	// Espera a que se deje de escribir: cada búsqueda va a la base.
	useEffect(() => {
		const timer = setTimeout(() => fetchProducts(searchTerm), searchTerm ? 300 : 0);
		return () => clearTimeout(timer);
	}, [searchTerm, fetchProducts]);

	const toggleProductSelection = (product: Product) => {
		const isSelected = selectedProducts.some((p) => p.id === product.id);
		if (isSelected) {
			setSelectedProducts(
				selectedProducts.filter((p) => p.id !== product.id),
			);
		} else {
			setSelectedProducts([...selectedProducts, product]);
		}
	};

	const handleFinish = () => {
		onSelect?.(selectedProducts);
		navigation.goBack();
	};

	const renderProductItem = ({ item }: { item: Product }) => {
		const isSelected = selectedProducts.some((p) => p.id === item.id);

		return (
			<TouchableOpacity
				style={[styles.card, { borderBottomColor: borderColor }]}
				activeOpacity={0.7}
				onPress={() => toggleProductSelection(item)}
			>
				<View style={{ flex: 1 }}>
					<Text style={[styles.name, { color: textColor }]}>
						{item.name}
					</Text>
					<Text
						style={{ color: subTextColor, fontSize: FontSize.sm }}
						numberOfLines={1}
					>
						{item.description || "Sin descripción"}
					</Text>
				</View>

				<SelectionMark type="check" selected={isSelected} size={24} />
			</TouchableOpacity>
		);
	};

	return (
		<View style={{ flex: 1, backgroundColor: bgApp }}>
			<ScreenHeader
				title={kind === "service" ? "Vincular Servicios" : "Vincular Productos"}
				onBack={() => navigation.goBack()}
				fontSizeTitle={FontSize.xl}
			/>

			<View style={styles.searchContainer}>
				<SearchInput
					value={searchTerm}
					onChangeText={setSearchTerm}
					onClear={() => setSearchTerm("")}
					placeholder={kind === "service" ? "Buscar servicio por nombre..." : "Buscar producto por nombre..."}
					colors={colors}
				/>
			</View>

			<Text style={[styles.headerSub, { color: subTextColor }]}>
				Busca y selecciona los {kind === "service" ? "servicios" : "productos"} que formarán parte de esta sección.
			</Text>

			{loadings.fetch ? (
				<View style={styles.centered}>
					<ActivityIndicator size="large" color={colors.businessBg} />
				</View>
			) : (
				<FlatList
					data={products.filter((p) => p.kind === kind)}
					keyExtractor={(item) => item.id}
					renderItem={renderProductItem}
					contentContainerStyle={styles.scrollContent}
					showsVerticalScrollIndicator={false}
					ListEmptyComponent={
						<Text
							style={[styles.emptyText, { color: subTextColor }]}
						>
							No se encontraron {kind === "service" ? "servicios" : "productos"}.
						</Text>
					}
				/>
			)}

			<View
				style={[
					styles.bottomContainer,
					{ borderTopColor: borderColor, backgroundColor: bgApp },
				]}
			>
				<PrimaryButton
					title={`Guardar cambios (${selectedProducts.length})`}
					style={saveBarButtonStyle}
					onPress={handleFinish}
					marginBottom={
						Math.max(insets.bottom, Spacing.md)
					}
				/>
			</View>
		</View>
	);
};

const styles = StyleSheet.create({
	scrollContent: {
		paddingHorizontal: Spacing.md,
		paddingBottom: Spacing.lg,
	},
	centered: {
		flex: 1,
		justifyContent: "center",
		alignItems: "center",
	},
	headerSub: {
		fontSize: FontSize.md,
		marginBottom: Spacing.md,
		paddingHorizontal: Spacing.md,
	},
	searchContainer: {
		marginHorizontal: Spacing.md,
		marginBottom: Spacing.sm,
	},
	card: {
		flexDirection: "row",
		alignItems: "center",
		paddingVertical: Spacing.md,
		paddingHorizontal: Spacing.xs,
		borderBottomWidth: StyleSheet.hairlineWidth,
	},
	name: {
		fontSize: FontSize.md,
		fontWeight: FontWeight.bold,
		marginBottom: Spacing.xs,
	},
	emptyText: {
		textAlign: "center",
		marginTop: Spacing.xxl, // Cambiado de 40 a Spacing.xxl (48)
		fontSize: FontSize.md,
	},
	bottomContainer: {
		padding: Spacing.md,
		borderTopWidth: 1,
	},
});
