import { friendlyError } from "@coco/shared/utils/friendlyError";
import { AddItemSheet, type AddChoice } from "@/screens/Catalog/components/AddItemSheet";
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
	Spacing,
} from "@coco/shared/config/theme";
import {
	ScreenHeader,
	InputField,
	PrimaryButton,
	saveBarButtonStyle,
} from "@coco/shared/components";
import { useModifiersGroup } from "@coco/shared/hooks/supabase/useModifiersGroup";
import { Modifier } from "@coco/shared/core/entities";
import { LinkedItemsField } from "@/screens/Catalog/components/LinkedItemsField";
import { examplesFor } from "@coco/shared/utils/categoryExamples";
import { SettingList, SettingSheet } from "@/components/SettingList";
import { SegmentedChoice } from "@coco/shared/components/SegmentedChoice";
import { NumberStepper } from "@coco/shared/components/NumberStepper";

type GroupErrors = Partial<Record<"name" | "range", string>>;

/** Nombre interno que se propone: el visible con las palabras unidas por "_". */
const internalFrom = (name: string) => name.trim().split(/\s+/).filter(Boolean).join("_");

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
	const examples = examplesFor(activeBusiness?.category);
	const { saveModifierGroup, getModifierGroupById, loadings } =
		useModifiersGroup();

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
		const options = formData.selectedModifier.length;
		if (min > max) found.range = "El mínimo supera al máximo";
		else if (min > options) found.range = `El mínimo es ${min} y el grupo tiene ${options} ${options === 1 ? "opción" : "opciones"}`;
		setErrors(found);
		if (!validation.report(found)) return;

		try {
			const savedId = await saveModifierGroup(currentGroupId, {
				name: formData.name.trim(),
				internalName: formData.internalName.trim() || internalFrom(formData.name),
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

	const [adding, setAdding] = useState<AddChoice | null>(null);
	const addModifiers = () =>
		setAdding({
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

	const orderModifiers = (ids: string[]) =>
		setFormData((prev) => ({
			...prev,
			selectedModifier: ids
				.map((id) => prev.selectedModifier.find((m) => m.id === id))
				.filter((m): m is Modifier => !!m),
		}));

	const [editingInternal, setEditingInternal] = useState(false);
	const min = Number(formData.minSelectable) || 0;
	const max = Number(formData.maxSelectable) || 1;
	const setRange = (nextMin: number, nextMax: number) => {
		setFormData((prev) => ({ ...prev, minSelectable: String(nextMin), maxSelectable: String(Math.max(nextMax, nextMin)) }));
		clearError("range");
	};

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
				<FormBlock>
				<View ref={validation.field("name")} collapsable={false}>
					<InputField
						label="Nombre que ve el cliente"
						maxLength={100}
						placeholder={`Ej. ${examples.group}`}
						value={formData.name}
						onChangeText={(val) => {
							setFormData({ ...formData, name: val, internalName: internalEdited.current ? formData.internalName : internalFrom(val) });
							clearError("name");
						}}
						error={errors.name}
						editable={!loadings.save}
						{...keys.next(0)}
					/>
				</View>
				</FormBlock>

				<FormBlock side="right">
				<LinkedItemsField
					label="Opciones del grupo"
					emptyText="Todavía no hay opciones. Agrega una existente o crea una nueva."
					addLabel="Agregar"
					items={formData.selectedModifier.map((m) => ({
						id: m.id,
						title: m.name,
						subtitle: m.extraPrice ? `+MXN$${m.extraPrice.toFixed(2)}` : "Sin costo extra",
					}))}
					disabled={loadings.save}
					onAdd={addModifiers}
					onReorder={orderModifiers}
					onRemove={handleRemoveProduct}
					onPressItem={handleEditModifier}
				/>
				</FormBlock>

				<FormBlock title="Reglas">
				<View ref={validation.field("range")} collapsable={false}>
					<SegmentedChoice
						label="¿Es obligatorio elegir?"
						value={min > 0 ? "yes" : "no"}
						options={[
							{ value: "yes", label: "Sí" },
							{ value: "no", label: "No" },
						]}
						onChange={(v) => setRange(v === "yes" ? 1 : 0, max)}
						disabled={loadings.save}
					/>
					{min > 0 && <NumberStepper label="Tiene que elegir al menos" value={min} min={1} max={99} onChange={(v) => setRange(v, max)} disabled={loadings.save} />}
					<NumberStepper label="Puede elegir hasta" value={max} min={Math.max(min, 1)} max={99} onChange={(v) => setRange(min, v)} disabled={loadings.save} />
					<FieldError flush message={errors.range} />
				</View>
				</FormBlock>

				<FormBlock>
				<SettingList
					title="Opcional"
					disabled={loadings.save}
					items={[
						{ key: "internal", label: "Nombre interno", hint: "Solo lo ves tú", value: formData.internalName || "El mismo", set: !!formData.internalName, onPress: () => setEditingInternal(true) },
						{ key: "available", label: "Visible para clientes", toggle: { value: formData.isAvailable, onChange: (val) => handleInputChange("isAvailable", val) } },
					]}
				/>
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
			<AddItemSheet choice={adding} onClose={() => setAdding(null)} />

			<SettingSheet visible={editingInternal} title="Nombre interno" hint="Te sirve para distinguir grupos parecidos." onClose={() => setEditingInternal(false)}>
				<InputField
					label="Nombre interno"
					showLabel={false}
					maxLength={100}
					placeholder={`Ej. ${internalFrom(examples.group)}`}
					value={formData.internalName}
					onChangeText={(val) => {
						internalEdited.current = true;
						setFormData({ ...formData, internalName: val });
					}}
				/>
			</SettingSheet>
		</SoftKeyboardAvoidingView>
	);
};

const styles = StyleSheet.create({
	scrollContent: { paddingHorizontal: 16, paddingBottom: 20 },
	centered: { flex: 1, justifyContent: "center", alignItems: "center" },
	bottomContainer: { padding: 16, borderTopWidth: 1 },
});
