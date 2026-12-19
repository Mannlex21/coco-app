import { StickyFooter } from "@coco/shared/components/StickyFooter";
import { FieldError } from "@coco/shared/components/FieldError";
import { useFormErrors } from "@coco/shared/hooks/useFormErrors";
import { useToast } from "@coco/shared/providers/ToastContext";
import { FormColumns, FormBlock } from "@coco/shared/components/FormColumns";
import { SegmentedChoice } from "@coco/shared/components/SegmentedChoice";
import { useState, useEffect } from "react";
import { KeyboardAwareScrollView } from "react-native-keyboard-aware-scroll-view";
import { Ionicons } from "@expo/vector-icons";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import {
	View,
	StyleSheet,
	ActivityIndicator,
} from "react-native";
import { Text } from "@coco/shared/components/Typography";
import { FontSize, BorderRadius, FontWeight } from "@coco/shared/config/theme";
import { useNavigation, useRoute } from "@react-navigation/native";
import { useTheme } from "@coco/shared/hooks/useTheme";
import { useDialog } from "@coco/shared/providers";
import { useFormKeys } from "@coco/shared/hooks/useFormKeys";
import { useSection } from "@coco/shared/hooks/supabase";
import { Product, WeeklySchedule } from "@coco/shared/core/entities/";
import {
	WeeklyScheduleField,
	isScheduleValid,
} from "@/components/WeeklyScheduleField";
import {
	PrimaryButton,
	saveBarButtonStyle,
	ScreenHeader,
	ToggleField,
	InputField,
	VisualizationPicker,
} from "@coco/shared/components";
import { LinkedItemsField } from "@/screens/Catalog/components/LinkedItemsField";
interface RouteParams {
	title?: string;
	sectionId?: string;
	returnScreen?: string;
}

export const SectionForm = () => {
	const navigation = useNavigation<any>();
	const route = useRoute<any>();
	const { title, sectionId } = (route.params as RouteParams) || {};
	const { colors } = useTheme();
	const { showDialog } = useDialog();
	const { showToast } = useToast();
	const validation = useFormErrors();
	const keys = useFormKeys();
	const insets = useSafeAreaInsets();
	const { getSectionById, saveSection, loadings } = useSection();
	const [errors, setErrors] = useState<{ name?: string; schedule?: string }>({});
	// Tras el alta guarda el id creado: los siguientes «Guardar» actualizan la misma sección.
	const [currentSectionId, setCurrentSectionId] = useState(sectionId);

	const subTextColor = colors.textSecondaryLight;
	const borderColor = colors.borderLight;
	const bgApp = colors.backgroundLight;

	const [formData, setFormData] = useState({
		name: "",
		description: "",
		isAvailable: true,
		visualizationType: "list" as "list" | "grid",
		scrollDirection: "vertical" as "vertical" | "horizontal",
		schedule: null as WeeklySchedule | null,
		selectedProducts: [] as Product[],
	});

	const handleInputChange = (key: keyof typeof formData, value: any) => {
		setFormData((prev) => ({ ...prev, [key]: value }));
	};

	useEffect(() => {
		if (sectionId) {
			(async () => {
				try {
					const data = await getSectionById(sectionId);
					if (data) {
						setFormData({
							name: data.name,
							description: data.description || "",
							isAvailable: data.isAvailable,
							visualizationType: data.visualizationType || "list",
							scrollDirection: data.scrollDirection,
							schedule: data.schedule,
							selectedProducts: data.products || [],
						});
					}
				} catch (error) {
					console.error("Error fetching section data:", error);
					showDialog({
						title: "Error",
						message:
							"No se pudieron cargar los datos de la sección.",
						intent: "error",
					});
					navigation.goBack();
				}
			})();
		}
	}, [sectionId, getSectionById]);

	const handleRemoveProduct = (productId: string) => {
		const filteredProducts = formData.selectedProducts.filter(
			(p) => p.id !== productId,
		);
		handleInputChange("selectedProducts", filteredProducts);
	};

	const addProducts = () =>
		navigation.navigate("AddItem", {
			title: "Agregar producto",
			noun: "producto",
			existing: {
				name: "ProductPicker",
				params: {
					alreadySelectedProducts: formData.selectedProducts,
					onSelect: (list: Product[]) =>
						handleInputChange("selectedProducts", list),
				},
			},
			create: {
				name: "ProductForm",
				params: {
					title: "Nuevo Producto",
					onCreated: (product: Product) =>
						setFormData((prev) => ({
							...prev,
							selectedProducts: [
								...prev.selectedProducts.filter((p) => p.id !== product.id),
								product,
							],
						})),
				},
			},
		});

	const orderProducts = () =>
		navigation.navigate("LinkedOrder", {
			title: "Ordenar productos",
			hint: "Mantén presionado y arrastra. El orden se guarda al pulsar «Guardar» en la sección.",
			items: formData.selectedProducts.map((p) => ({
				id: p.id,
				title: p.name,
				subtitle: `MXN$${p.price?.toFixed(2) || "0.00"}`,
			})),
			onChange: (ids: string[]) =>
				setFormData((prev) => ({
					...prev,
					selectedProducts: ids
						.map((id) => prev.selectedProducts.find((p) => p.id === id))
						.filter((p): p is Product => !!p),
				})),
		});

	const handleSave = async () => {
		const found: { name?: string; schedule?: string } = {};
		if (!formData.name.trim()) found.name = "Escribe un nombre para la sección";
		if (!isScheduleValid(formData.schedule)) {
			found.schedule = "Revisa días y horas (formato 24 h)";
		}
		setErrors(found);
		if (!validation.report(found)) return;
		try {
			const productIds = formData.selectedProducts.map((p) => p.id);
			const savedId = await saveSection(currentSectionId, {
				name: formData.name.trim(),
				description: formData.description.trim(),
				isAvailable: formData.isAvailable,
				visualizationType: formData.visualizationType,
				scrollDirection: formData.visualizationType === "grid" ? formData.scrollDirection : "vertical",
				schedule: formData.schedule,
				productIds,
			}, setCurrentSectionId);
			if (savedId) setCurrentSectionId(savedId);
			showToast(currentSectionId ? "Sección actualizada" : "Sección creada");
			navigation.goBack();
		} catch (error: any) {
			validation.notice.show("error", error.message || "No se pudo guardar la sección.");
		}
	};

	if (loadings.fetch && sectionId) {
		return (
			<View style={[styles.centered, { backgroundColor: bgApp }]}>
				<ActivityIndicator size="large" color={colors.businessBg} />
			</View>
		);
	}

	return (
		<View style={{ flex: 1, backgroundColor: bgApp }}>
			<ScreenHeader
				title={title || "Formulario Sección"}
				onBack={() => navigation.goBack()}
				fontSizeTitle={FontSize.xl}
			/>

			<KeyboardAwareScrollView
				ref={validation.scrollRef as any}
				style={{ flex: 1 }}
				contentContainerStyle={styles.scrollContent}
				keyboardShouldPersistTaps="handled"
				enableOnAndroid={true}
				extraScrollHeight={16}
				showsVerticalScrollIndicator={false}
			>
				<FormColumns>
				<FormBlock>
				<View ref={validation.field("name")} collapsable={false}>
					<InputField
						label="Nombre de la sección"
						maxLength={60}
						placeholder="Ejemplo: Hamburguesas, Bebidas o Postres"
						value={formData.name}
						onChangeText={(text) => {
							handleInputChange("name", text);
							if (errors.name) setErrors((e) => ({ ...e, name: undefined }));
						}}
						error={errors.name}
						editable={!loadings.save} // Bloqueamos por guardado
						showLabel={true}
						{...keys.next(0)}
					/>
				</View>
				</FormBlock>

				<FormBlock side="right">
				<LinkedItemsField
					label="Productos de la sección"
					emptyText="Todavía no hay productos. Agrega uno existente o crea uno nuevo."
					addLabel="Agregar"
					items={formData.selectedProducts.map((p) => ({
						id: p.id,
						title: p.name,
						subtitle: `MXN$${p.price?.toFixed(2) || "0.00"}`,
					}))}
					disabled={loadings.save}
					onAdd={addProducts}
					onOrder={orderProducts}
					onRemove={handleRemoveProduct}
				/>
				</FormBlock>

				<FormBlock>
				<InputField
					label="Descripción (Opcional)"
					maxLength={200}
					placeholder="Ejemplo: Todos nuestros combos incluyen papas y refresco."
					value={formData.description}
					onChangeText={(text) =>
						handleInputChange("description", text)
					}
					{...keys.field(1)} multiline
					editable={!loadings.save} // Bloqueamos por guardado
					showLabel={true}
				/>
				</FormBlock>

				<FormBlock>
				<View style={[styles.divider]}>
					<ToggleField
						label="Disponibilidad"
						activeDescription="Los clientes pueden ver esta sección"
						inactiveDescription="Sección oculta"
						value={formData.isAvailable}
						onValueChange={(val) =>
							handleInputChange("isAvailable", val)
						}
						disabled={loadings.save} // Bloqueamos por guardado
					/>
				</View>
				</FormBlock>

				<FormBlock>
				<View style={[styles.divider]}>
					<VisualizationPicker
						type={formData.visualizationType}
						setType={(type) =>
							handleInputChange("visualizationType", type)
						}
						label="Visualización de productos"
					/>
					<SegmentedChoice
						label="Desplazamiento"
						value={formData.visualizationType === "grid" ? formData.scrollDirection : "vertical"}
						options={[
							{ value: "vertical", label: "Vertical", icon: "swap-vertical" },
							{ value: "horizontal", label: "Horizontal", icon: "swap-horizontal" },
						]}
						onChange={(v) => handleInputChange("scrollDirection", v)}
						disabled={formData.visualizationType !== "grid"}
						hint={
							formData.visualizationType === "grid"
								? formData.scrollDirection === "horizontal"
									? "Una sola fila deslizable, con tarjetas que destacan la imagen."
									: "Los productos se acomodan en columnas hacia abajo."
								: "Solo disponible con la visualización en cuadrícula."
						}
					/>
				</View>
				</FormBlock>

				<FormBlock side="right">
				<View style={[styles.divider]}>
					<WeeklyScheduleField
						label="Horario de la sección"
						value={formData.schedule}
						onChange={(schedule) => {
							handleInputChange("schedule", schedule);
							if (errors.schedule) setErrors((e) => ({ ...e, schedule: undefined }));
						}}
						activeDescription="La sección solo se muestra al cliente dentro de este horario (ej. desayunos)."
						inactiveDescription="Sin horario: se muestra siempre que esté disponible."
					/>

					<View ref={validation.field("schedule")} collapsable={false}>
						<FieldError flush message={errors.schedule} />
					</View>


				</View>
				</FormBlock>

				</FormColumns>
			</KeyboardAwareScrollView>

			<StickyFooter notice={validation.notice}
				style={[
					styles.bottomContainer,
					{ borderTopColor: borderColor, backgroundColor: bgApp },
				]}
			>
				<PrimaryButton
					title="Guardar Cambios"
					style={saveBarButtonStyle}
					onPress={handleSave}
					loading={loadings.save} // Pasamos la carga de guardado aquí
					marginBottom={Math.max(insets.bottom, 12)}
				/>
			</StickyFooter>
		</View>
	);
};

const styles = StyleSheet.create({
	scrollContent: {
		paddingHorizontal: 16,
		paddingBottom: 20,
	},
	centered: {
		flex: 1,
		justifyContent: "center",
		alignItems: "center",
	},
	headerSub: {
		fontSize: FontSize.md,
		marginBottom: 20,
		marginTop: 4,
	},
	label: {
		fontSize: FontSize.md,
		fontWeight: FontWeight.bold,
		marginBottom: 8,
		marginTop: 15,
	},
	divider: {
		marginVertical: 5,
	},
	dividerLine: {
		height: 1,
		marginVertical: 5,
	},
	addProductBtn: {
		flexDirection: "row",
		alignItems: "center",
		justifyContent: "center",
		padding: 12,
		borderRadius: BorderRadius.md,
		borderWidth: 1,
		borderStyle: "dashed",
		marginTop: 5,
		gap: 6,
	},
	addProductBtnText: {
		fontWeight: "600",
		fontSize: 14,
	},
	bottomContainer: {
		padding: 16,
		borderTopWidth: 1,
	},
});
