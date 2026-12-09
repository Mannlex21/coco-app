import { usePermission } from "@coco/shared/hooks/useStaffAccess";
import { useState, useEffect } from "react";
import { KeyboardAwareScrollView } from "react-native-keyboard-aware-scroll-view";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useTheme } from "@coco/shared/hooks/useTheme";
import { useNavigation, useRoute } from "@react-navigation/native";
import {
	StyleSheet,
	TouchableOpacity,
	View,
	Platform,
} from "react-native";
import { Text } from "@coco/shared/components/Typography";
import { FontSize, BorderRadius, FontWeight } from "@coco/shared/config/theme";
import { InputField, ToggleField } from "@coco/shared/components";
import { useDialog } from "@coco/shared/providers";
import { Modifier } from "@coco/shared/core/entities";

interface RouteParams {
	modifier?: Modifier; // Pasamos el objeto completo si es edición
	onModifierSaved?: (mod: Modifier) => void;
}

export const ModifierForm = () => {
	const navigation = useNavigation<any>();
	const route = useRoute();
	const insets = useSafeAreaInsets();
	const { showDialog } = useDialog();
	const [errors, setErrors] = useState<{ name?: string; price?: string }>({});

	const params = (route.params as RouteParams) || {};
	const { modifier } = params;
	const canEditPrices = usePermission("prices_edit") || !modifier;

	const { colors } = useTheme();

	const subTextColor = colors.textSecondaryLight;
	const borderColor = colors.borderLight;
	const bgApp = colors.backgroundLight;

	const [form, setForm] = useState({
		name: "",
		extraPrice: "",
		isAvailable: true,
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
			});
		}
	}, [modifier]);

	const handleSave = async () => {
		const price = parseFloat(form.extraPrice) || 0;
		const found: { name?: string; price?: string } = {};
		if (!form.name.trim()) found.name = "Escribe el nombre del modificador.";
		if (price < 0) found.price = "El precio extra no puede ser negativo.";
		setErrors(found);
		if (found.name || found.price) return;

		// 1. Estructuramos el objeto Modificador
		const savedModifier: Modifier = {
			// Si ya tenía ID (edición), lo conservamos. Si es nuevo, le damos un ID temporal.
			id:
				modifier?.id ||
				`temp-${Date.now()}-${Math.random().toString(36).substr(2, 9)}`,
			name: form.name.trim(),
			extraPrice: price,
			isAvailable: form.isAvailable,
		};

		// 2. Lo devolvemos por el callback al flujo (Picker o Formulario Padre)
		if (params.onModifierSaved) {
			params.onModifierSaved(savedModifier);
		}

		showDialog({
			title: "¡Listo!",
			message: `Modificador ${modifier ? "actualizado" : "agregado"} temporalmente.`,
			intent: "success",
		});

		navigation.goBack();
	};

	return (
		<View style={{ flex: 1, backgroundColor: bgApp }}>
			<KeyboardAwareScrollView
				style={{ flex: 1 }}
				contentContainerStyle={styles.scrollContent}
				keyboardShouldPersistTaps="handled"
				enableOnAndroid={true}
				extraScrollHeight={16}
				showsVerticalScrollIndicator={false}
			>
				<Text style={[styles.headerSub, { color: subTextColor }]}>
					Configura los datos del modificador u opción. Los cambios se
					guardarán definitivamente al crear/guardar el grupo.
				</Text>

				<InputField
					label="Nombre del modificador"
					maxLength={100}
					placeholder="Ej. Tocineta Crujiente"
					value={form.name}
					onChangeText={(val) => {
						setForm({ ...form, name: val });
						if (errors.name) setErrors((e) => ({ ...e, name: undefined }));
					}}
					error={errors.name}
				/>

				<InputField
					label="Precio extra (MXN)"
					placeholder="0.00"
					value={form.extraPrice}
					editable={canEditPrices}
					onChangeText={(val) => {
						setForm({ ...form, extraPrice: val.replace(/[^0-9.]/g, "") });
						if (errors.price) setErrors((e) => ({ ...e, price: undefined }));
					}}
					maxLength={8}
					error={errors.price}
					keyboardType="numeric"
				/>

				<View
					style={[styles.divider, { backgroundColor: colors.borderLight }]}
				/>

				<ToggleField
					label="Disponibilidad"
					activeDescription="Los clientes pueden ver este modificador"
					inactiveDescription="Modificador oculto"
					value={form.isAvailable}
					onValueChange={(val) =>
						setForm({ ...form, isAvailable: val })
					}
				/>
			</KeyboardAwareScrollView>

			<View
				style={[
					styles.bottomContainer,
					{ borderTopColor: borderColor, backgroundColor: bgApp },
				]}
			>
				<TouchableOpacity
					style={[
						styles.saveBtn,
						{
							backgroundColor: colors.businessBg,
							marginBottom:
								Platform.OS === "ios" ? insets.bottom : 12,
						},
					]}
					onPress={handleSave}
				>
					<Text style={[styles.saveBtnText, { color: colors.textOnPrimary }]}>
						{modifier ? "Actualizar" : "Agregar"}
					</Text>
				</TouchableOpacity>
			</View>
		</View>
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
