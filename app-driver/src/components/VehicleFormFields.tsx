import { useEffect, type Dispatch, type SetStateAction } from "react";
import {
	View,
	StyleSheet,
	TouchableOpacity,
} from "react-native";
import { Text } from "@coco/shared/components/Typography";
import { Ionicons } from "@expo/vector-icons";
import { useTheme } from "@coco/shared/hooks/useTheme";
import { useCatalogs } from "@coco/shared/hooks/supabase";
import { BorderRadius, FontSize, FontWeight, Spacing } from "@coco/shared/config/theme";
import { InputField } from "@coco/shared/components";
import type { VehicleForm } from "@/hooks/useVehicles";

// El tipo se elige al abrir el formulario (el primero que ofrezca la base, prefiriendo moto).
export const EMPTY_VEHICLE: VehicleForm = { type: "", brand: "", model: "", color: "", plate: "" };

export const vehicleIcon = (icon: string | undefined) =>
	(icon && icon in Ionicons.glyphMap ? icon : "car-outline") as keyof typeof Ionicons.glyphMap;

interface Props {
	form: VehicleForm;
	setForm: Dispatch<SetStateAction<VehicleForm>>;
	busy: boolean;
}

/** Tipo de vehículo (con lo que permite cada uno) y sus datos. Lo usan el alta inicial y "Mis vehículos". */
export const VehicleFormFields = ({ form, setForm, busy }: Props) => {
	const { colors } = useTheme();
	const { vehicleTypes, vehicle } = useCatalogs();
	// Alta nueva: preselecciona un tipo en cuanto hay catálogo.
	useEffect(() => {
		if (!form.type && vehicleTypes.length > 0) {
			const first = vehicleTypes.find((v) => v.id === "motorcycle") ?? vehicleTypes[0];
			setForm((f) => ({ ...f, type: first.id }));
		}
	}, [form.type, vehicleTypes, setForm]);
	// Editar un vehículo cuyo tipo ya no se ofrece: se conserva como opción.
	const options = vehicleTypes.some((v) => v.id === form.type) || !vehicle(form.type)
		? vehicleTypes
		: [...vehicleTypes, vehicle(form.type)!];
	return (
		<>
			<Text style={[styles.label, { color: colors.textSecondaryLight }]}>Tipo de vehículo</Text>
			<View style={{ gap: Spacing.sm }}>
				{options.map((t) => {
					const active = form.type === t.id;
					return (
						<TouchableOpacity
							key={t.id}
							style={[
								styles.option,
								{ borderColor: colors.borderLight, backgroundColor: colors.surfaceLight },
								active && { borderColor: colors.driverBg, backgroundColor: colors.infoLight },
							]}
							onPress={() => setForm((f) => ({ ...f, type: t.id }))}
							disabled={busy}
							activeOpacity={0.8}
						>
							<Ionicons
								name={vehicleIcon(t.icon)}
								size={26}
								color={active ? colors.driverBg : colors.textSecondaryLight}
							/>
							<View style={{ flex: 1 }}>
								<Text style={[styles.name, { color: colors.textPrimaryLight }]}>{t.label}</Text>
								<Text style={{ color: colors.textSecondaryLight, fontSize: FontSize.sm }}>
									{t.description}
								</Text>
							</View>
							{active && <Ionicons name="checkmark-circle" size={22} color={colors.driverBg} />}
						</TouchableOpacity>
					);
				})}
			</View>
			<InputField label="Marca" placeholder="Ej. Nissan" maxLength={40} value={form.brand}
				onChangeText={(v) => setForm((f) => ({ ...f, brand: v }))} editable={!busy} showLabel />
			<InputField label="Modelo" placeholder="Ej. NP300" maxLength={40} value={form.model}
				onChangeText={(v) => setForm((f) => ({ ...f, model: v }))} editable={!busy} showLabel />
			<InputField label="Color" placeholder="Ej. Blanca" maxLength={30} value={form.color}
				onChangeText={(v) => setForm((f) => ({ ...f, color: v }))} editable={!busy} showLabel />
			{(vehicle(form.type)?.requiresPlate ?? true) && (
				<InputField label="Placa (opcional)" placeholder="ABC-123" maxLength={12} value={form.plate} autoCapitalize="characters"
					onChangeText={(v) => setForm((f) => ({ ...f, plate: v }))} editable={!busy} showLabel />
			)}
		</>
	);
};

const styles = StyleSheet.create({
	label: { fontSize: FontSize.sm, fontWeight: FontWeight.semibold },
	option: {
		flexDirection: "row",
		alignItems: "center",
		gap: Spacing.md,
		borderWidth: 1,
		borderRadius: BorderRadius.lg,
		padding: Spacing.md,
	},
	name: { fontSize: FontSize.md, fontWeight: FontWeight.bold },
});
