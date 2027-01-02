import { friendlyError } from "@coco/shared/utils/friendlyError";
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
import {
	StyleSheet,
	TouchableOpacity,
	View,
} from "react-native";
import { Text } from "@coco/shared/components/Typography";
import { FontSize, BorderRadius, FontWeight } from "@coco/shared/config/theme";
import { InputField } from "@coco/shared/components";
import { useFormKeys } from "@coco/shared/hooks/useFormKeys";
import { Modifier } from "@coco/shared/core/entities";
import { ImageField } from "@/screens/Catalog/components/ImageField";
import { examplesFor } from "@coco/shared/utils/categoryExamples";
import { useAppStore } from "@coco/shared/hooks/useAppStore";
import { SettingList, SettingSheet } from "@/components/SettingList";
import { useModifiers } from "@coco/shared/hooks/supabase/useModifiers";
import { ScreenHeader, saveBarButtonStyle } from "@coco/shared/components";

interface RouteParams {
	modifier?: Modifier; // Pasamos el objeto completo si es edición
	// Se llama con el modificador ya guardado (alta o edición).
	onModifierSaved?: (mod: Modifier) => void;
}

export const ModifierForm = () => {
	const examples = examplesFor(useAppStore((s) => s.activeBusiness?.category));
	const navigation = useNavigation<any>();
	const route = useRoute();
	const insets = useSafeAreaInsets();
	const { showToast } = useToast();
	const validation = useFormErrors();
	const keys = useFormKeys();
	const [errors, setErrors] = useState<{ name?: string; price?: string }>({});

	const params = (route.params as RouteParams) || {};
	const { modifier } = params;
	const canEditPrices = usePermission("prices_edit") || !modifier;

	const { colors } = useTheme();
	const { saveModifier } = useModifiers();
	const [saving, setSaving] = useState(false);

	const borderColor = colors.borderLight;
	const bgApp = colors.backgroundLight;

	const [form, setForm] = useState({
		name: "",
		extraPrice: "",
		isAvailable: true,
		imageUrl: undefined as string | undefined,
	});

	// Cargamos datos si es edición (en memoria)
	useEffect(() => {
		if (modifier) {
			setForm({
				name: modifier.name,
				extraPrice:
					modifier.extraPrice != null
						? modifier.extraPrice.toString()
						: "0",
				isAvailable: modifier.isAvailable ?? true,
				imageUrl: modifier.imageUrl,
			});
		}
	}, [modifier]);

	const [sheet, setSheet] = useState<"photo" | null>(null);

	const handleSave = async () => {
		const price = parseAmount(form.extraPrice) || 0;
		const found: { name?: string; price?: string } = {};
		if (!form.name.trim()) found.name = "Escribe el nombre del modificador";
		if (form.extraPrice.trim() && !(parseAmount(form.extraPrice) >= 0)) found.price = "Escribe un precio válido";
		setErrors(found);
		if (!validation.report(found)) return;

		setSaving(true);
		try {
			const saved = await saveModifier(
				{ name: form.name.trim(), extraPrice: price, isAvailable: form.isAvailable, imageUrl: form.imageUrl },
				modifier?.id,
			);
			params.onModifierSaved?.(saved);
			showToast("Modificador guardado");
			navigation.goBack();
		} catch (error) {
			console.error(error);
			validation.notice.show("error", friendlyError(error, "No pudimos guardar el modificador en este momento."));
		} finally {
			setSaving(false);
		}
	};

	return (
		<SoftKeyboardAvoidingView style={{ flex: 1, backgroundColor: bgApp }}>
			<ScreenHeader
				title={modifier ? "Editar modificador" : "Nuevo modificador"}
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
						label="Nombre del modificador"
						maxLength={100}
						placeholder={`Ej. ${examples.option}`}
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
						label="Precio extra (MXN, 0 = gratis)"
						placeholder="0.00"
						value={form.extraPrice}
						editable={canEditPrices}
						onChangeText={(val) => {
							setForm({ ...form, extraPrice: val });
							if (errors.price) setErrors((e) => ({ ...e, price: undefined }));
						}}
						error={errors.price}
						{...keys.last(1, handleSave, saving)}
					/>
				</View>
				</FormBlock>

				<FormBlock side="right">
				<SettingList
					title="Opcional"
					disabled={saving}
					items={[
						{ key: "photo", label: "Foto", value: form.imageUrl ? "Con foto" : "Sin agregar", set: !!form.imageUrl, onPress: () => setSheet("photo") },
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
							marginBottom:
								Math.max(insets.bottom, 12),
						},
					]}
					onPress={handleSave}
					disabled={saving}
				>
					<Text style={[styles.saveBtnText, { color: colors.textOnPrimary }]}>
						{saving ? "Guardando..." : modifier ? "Guardar cambios" : "Crear modificador"}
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
		</SoftKeyboardAvoidingView>
	);
};

const styles = StyleSheet.create({
	scrollContent: { paddingHorizontal: 16, paddingTop: 16, paddingBottom: 20 },
	headerSub: { fontSize: FontSize.md, marginBottom: 20, marginTop: 4 },
	divider: {
		marginVertical: 15,
		height: 1,
	},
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
