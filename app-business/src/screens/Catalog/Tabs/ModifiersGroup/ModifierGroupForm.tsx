import { friendlyError } from "@coco/shared/utils/friendlyError";
import { StickyFooter } from "@coco/shared/components/StickyFooter";
import { SoftKeyboardAvoidingView } from "@coco/shared/components/SoftKeyboardAvoidingView";
import { FieldError } from "@coco/shared/components/FieldError";
import { useFormErrors } from "@coco/shared/hooks/useFormErrors";
import { useToast } from "@coco/shared/providers/ToastContext";
import { FormColumns, FormBlock } from "@coco/shared/components/FormColumns";
import { useEffect, useRef, useState } from "react";
import { useTheme } from "@coco/shared/hooks/useTheme";
import { useFormKeys } from "@coco/shared/hooks/useFormKeys";
import { useNavigation, useRoute } from "@react-navigation/native";
import { FormScrollView } from "@coco/shared/components/FormScrollView";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import {
	ActivityIndicator,
	StyleSheet,
	View,
} from "react-native";
import { useAppStore } from "@coco/shared/hooks/useAppStore";
import {
	FontSize,
	BorderRadius,
	FontWeight,
	Spacing,
} from "@coco/shared/config/theme";
import {
	ScreenHeader,
	InputField,
	ToggleField,
	PrimaryButton,
	saveBarButtonStyle,
} from "@coco/shared/components";
import { useModifiersGroup } from "@coco/shared/hooks/supabase/useModifiersGroup";
import { Modifier } from "@coco/shared/core/entities";
import { LinkedItemsField } from "@/screens/Catalog/components/LinkedItemsField";

type GroupErrors = Partial<Record<"name" | "internalName" | "range" | "options", string>>;

interface RouteParams {
	title?: string;
	groupId?: string;
	// Alta desde otro formulario (ej. un producto): al guardar se avisa y se vuelve.
	onCreated?: (group: { id: string; name: string }) => void;
}

export const ModifierGroupForm = () => {
	const navigation = useNavigation<any>();
	const route = useRoute();
	const insets = useSafeAreaInsets();

	const { title, groupId, onCreated } = (route.params as RouteParams) || {};
	// Tras el alta guarda el id creado: los siguientes «Guardar» actualizan el mismo grupo.
	const [currentGroupId, setCurrentGroupId] = useState(groupId);

	const { colors } = useTheme();
	const { showToast } = useToast();
	const validation = useFormErrors();
	const keys = useFormKeys();
	const { activeBusiness } = useAppStore();
	const { saveModifierGroup, getModifierGroupById, loadings } =
		useModifiersGroup();

	const borderColor = colors.borderLight;
	const [errors, setErrors] = useState<GroupErrors>({});
	const clearError = (key: keyof GroupErrors) => setErrors((e) => (e[key] ? { ...e, [key]: undefined } : e));

	// Al crear, el nombre interno se copia del visible (palabras unidas con "_") hasta que el usuario lo toca.
	const internalEdited = useRef(!!groupId);

	const [formData, setFormData] = useState({
		name: "",
		internalName: "",
		minSelectable: "0",
		maxSelectable: "1",
		isAvailable: true,
		selectedModifier: [] as Modifier[],
	});

	useEffect(() => {
		loadData();
	}, []);

	const loadData = async () => {
		if (!activeBusiness?.id || !groupId) return;

		try {
			const currentGroup = await getModifierGroupById(groupId);

			if (currentGroup) {
				setFormData({
					name: currentGroup.name,
					internalName: currentGroup.internalName || "",
					minSelectable: currentGroup.minSelectable.toString(),
					maxSelectable: currentGroup.maxSelectable.toString(),
					isAvailable: currentGroup.isAvailable,
					selectedModifier: currentGroup.choices || [],
				});
			}
		} catch (error) {
			console.error(error);
		}
	};

	const handleSave = async () => {
		const min = Number.parseInt(formData.minSelectable) || 0;
		const max = Number.parseInt(formData.maxSelectable) || 1;

		const found: GroupErrors = {};
		if (!formData.name.trim()) found.name = "Escribe el nombre visible";
		if (!formData.internalName.trim()) found.internalName = "Escribe el nombre interno";
		const options = formData.selectedModifier.length;
		if (min > max) found.range = "El mínimo supera al máximo";
		else if (min > options) found.range = `El mínimo es ${min} y el grupo tiene ${options} ${options === 1 ? "opción" : "opciones"}`;
		setErrors(found);
		if (!validation.report(found)) return;

		try {
			const savedId = await saveModifierGroup(currentGroupId, {
				name: formData.name.trim(),
				internalName: formData.internalName.trim(),
				minSelectable: min,
				maxSelectable: max,
				isAvailable: formData.isAvailable,
				choices: formData.selectedModifier,
			}, setCurrentGroupId);
			setCurrentGroupId(savedId);
			if (onCreated && !groupId) onCreated({ id: savedId, name: formData.name.trim() });
			showToast("Grupo de modificadores guardado");
			navigation.goBack();
		} catch (error) {
			console.error(error);
			validation.notice.show("error", friendlyError(error, "No pudimos guardar los modificadores en este momento."));
		}
	};

	const handleInputChange = (key: keyof typeof formData, value: any) => {
		setFormData((prev) => ({ ...prev, [key]: value }));
	};

	const handleRemoveProduct = (productId: string) => {
		const filteredProducts = formData.selectedModifier.filter(
			(p) => p.id !== productId,
		);
		handleInputChange("selectedModifier", filteredProducts);
	};

	const handleEditModifier = (id: string) => {
		const modifier = formData.selectedModifier.find((m) => m.id === id);
		if (!modifier) return;
		navigation.navigate("ModifierForm", {
			modifier,
			onModifierSaved: (updatedMod: Modifier) =>
				setFormData((prev) => ({
					...prev,
					selectedModifier: prev.selectedModifier.map((m) =>
						m.id === updatedMod.id ? updatedMod : m,
					),
				})),
		});
	};

	const addModifiers = () =>
		navigation.navigate("AddItem", {
			title: "Agregar modificador",
			noun: "modificador",
			existing: {
				name: "ModifierPicker",
				params: {
					currentMemoryModifiers: formData.selectedModifier,
					onSelect: (list: Modifier[]) =>
						handleInputChange("selectedModifier", list),
				},
			},
			create: {
				name: "ModifierForm",
				params: {
					onModifierSaved: (mod: Modifier) =>
						setFormData((prev) => ({
							...prev,
							selectedModifier: [
								...prev.selectedModifier.filter((m) => m.id !== mod.id),
								mod,
							],
						})),
				},
			},
		});

	const orderModifiers = () =>
		navigation.navigate("LinkedOrder", {
			title: "Ordenar modificadores",
			hint: "Mantén presionado y arrastra. El orden se guarda al pulsar «Guardar» en el grupo.",
			items: formData.selectedModifier.map((m) => ({
				id: m.id,
				title: m.name,
				subtitle: m.extraPrice ? `+MXN$${m.extraPrice.toFixed(2)}` : "Sin costo extra",
			})),
			onChange: (ids: string[]) =>
				setFormData((prev) => ({
					...prev,
					selectedModifier: ids
						.map((id) => prev.selectedModifier.find((m) => m.id === id))
						.filter((m): m is Modifier => !!m),
				})),
		});

	if (loadings.fetch) {
		return (
			<View
				style={[
					styles.centered,
					{ backgroundColor: colors.backgroundLight },
				]}
			>
				<ActivityIndicator size="large" color={colors.businessBg} />
			</View>
		);
	}

	return (
		<SoftKeyboardAvoidingView style={{ flex: 1, backgroundColor: colors.backgroundLight }}>
			<ScreenHeader
				title={title || "Formulario Modificadores"}
				fontSizeTitle={FontSize.xl}
				onBack={() => navigation.goBack()}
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
						label="Nombre visible para el cliente"
						maxLength={100}
						placeholder="Ej. Escoge tu refresco o Agrega extras"
						value={formData.name}
						onChangeText={(val) => {
							setFormData({
								...formData,
								name: val,
								internalName: internalEdited.current ? formData.internalName : val.trim().split(/\s+/).filter(Boolean).join("_"),
							});
							clearError("name");
							if (!internalEdited.current) clearError("internalName");
						}}
						error={errors.name}
						editable={!loadings.save}
						{...keys.next(0)}
					/>
				</View>
				</FormBlock>

				<FormBlock title="Identificación interna" weight={1.1}>
				<View ref={validation.field("internalName")} collapsable={false}>
					<InputField
						label="Nombre interno"
						maxLength={100}
						placeholder="Ej. Modificadores_Alitas_combos"
						value={formData.internalName}
						onChangeText={(val) => {
							internalEdited.current = true;
							setFormData({ ...formData, internalName: val });
							clearError("internalName");
						}}
						error={errors.internalName}
						editable={!loadings.save}
						{...keys.next(1)}
					/>
				</View>
				</FormBlock>

				<FormBlock title="Modificadores" side="right">
				<LinkedItemsField
					label="Modificadores del grupo"
					emptyText="Todavía no hay modificadores. Agrega uno existente o crea uno nuevo."
					addLabel="Agregar"
					items={formData.selectedModifier.map((m) => ({
						id: m.id,
						title: m.name,
						subtitle: m.extraPrice ? `+MXN$${m.extraPrice.toFixed(2)}` : "Sin costo extra",
					}))}
					disabled={loadings.save}
					onAdd={addModifiers}
					onOrder={orderModifiers}
					onRemove={handleRemoveProduct}
					onPressItem={handleEditModifier}
				/>
				</FormBlock>

				<FormBlock title="Reglas de selección" weight={1.2}>
				<View ref={validation.field("range")} collapsable={false}>
					<View style={styles.rowInputs}>
						<View style={{ flex: 1 }}>
							<InputField
								label="Mín. permitidos"
								placeholder="0"
								value={formData.minSelectable}
								onChangeText={(val) => {
									setFormData({ ...formData, minSelectable: val.replace(/\D/g, "") });
									clearError("range");
								}}
								maxLength={2}
															keyboardType="number-pad"
								editable={!loadings.save}
								{...keys.next(2)}
							/>
						</View>
						<View style={{ width: 16 }} />
						<View style={{ flex: 1 }}>
							<InputField
								label="Máx. permitidos"
								placeholder="1"
								value={formData.maxSelectable}
								onChangeText={(val) => {
									setFormData({ ...formData, maxSelectable: val.replace(/\D/g, "") });
									clearError("range");
								}}
								maxLength={2}
								keyboardType="number-pad"
								editable={!loadings.save}
								{...keys.last(3, handleSave, loadings.save)}
							/>
						</View>
					</View>
					<FieldError flush message={errors.range} />
				</View>
				</FormBlock>

				<FormBlock title="Estado" weight={1}>
				<View style={styles.divider}>
					<ToggleField
						label="Disponibilidad"
						activeDescription="Los clientes pueden ver este grupo de modificadores"
						inactiveDescription="Grupo de modificadores oculto"
						value={formData.isAvailable}
						onValueChange={(val) =>
							setFormData({ ...formData, isAvailable: val })
						}
						disabled={loadings.save}
					/>
				</View>
				</FormBlock>

				</FormColumns>
			</FormScrollView>

			<StickyFooter notice={validation.notice}
				style={[
					styles.bottomContainer,
					{
						borderTopColor: colors.borderLight,
						backgroundColor: colors.backgroundLight,
					},
					loadings.save && { opacity: 0.5 },
				]}
			>
				<PrimaryButton
					title={`Guardar cambios`}
					style={saveBarButtonStyle}
					onPress={handleSave}
					disabled={loadings.save}
					loading={loadings.save}
					marginBottom={
						Math.max(insets.bottom, Spacing.md)
					}
				/>
			</StickyFooter>
		</SoftKeyboardAvoidingView>
	);
};

const styles = StyleSheet.create({
	scrollContent: { paddingHorizontal: 16, paddingBottom: 20 },
	centered: { flex: 1, justifyContent: "center", alignItems: "center" },
	headerSub: { fontSize: FontSize.md, marginBottom: 20, marginTop: 4 },
	divider: { marginVertical: 10 },
	rowInputs: { flexDirection: "row", alignItems: "center", marginBottom: 5 },
	bottomContainer: { padding: 16, borderTopWidth: 1 },
	saveBtn: {
		padding: 16,
		borderRadius: BorderRadius.md,
		alignItems: "center",
	},
	saveBtnText: { fontWeight: FontWeight.bold, fontSize: 16 },
	addModifierBtn: {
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
	addModifierBtnText: { fontWeight: "600", fontSize: 14 },
});
