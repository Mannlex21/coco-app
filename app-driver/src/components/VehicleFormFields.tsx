import type { Dispatch, SetStateAction } from "react";
import { View, Text, StyleSheet, TouchableOpacity } from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { useTheme } from "@coco/shared/hooks/useTheme";
import { VEHICLE_DESCRIPTIONS, VEHICLE_LABELS } from "@coco/shared/constants";
import type { VehicleType } from "@coco/shared/core/entities";
import { BorderRadius, FontSize, FontWeight, Spacing } from "@coco/shared/config/theme";
import { InputField } from "@coco/shared/components";
import type { VehicleForm } from "@/hooks/useVehicles";

export const EMPTY_VEHICLE: VehicleForm = { type: "motorcycle", brand: "", model: "", color: "", plate: "" };

export const VEHICLE_TYPES = Object.keys(VEHICLE_LABELS) as VehicleType[];

export const VEHICLE_ICONS: Record<VehicleType, keyof typeof Ionicons.glyphMap> = {
	bicycle: "bicycle-outline",
	motorcycle: "speedometer-outline",
	car: "car-outline",
	pickup: "car-sport-outline",
	van: "bus-outline",
	truck: "cube-outline",
};

interface Props {
	form: VehicleForm;
	setForm: Dispatch<SetStateAction<VehicleForm>>;
	busy: boolean;
}

/** Tipo de vehículo (con lo que permite cada uno) y sus datos. Lo usan el alta inicial y "Mis vehículos". */
export const VehicleFormFields = ({ form, setForm, busy }: Props) => {
	const { colors } = useTheme();
	return (
		<>
			<Text style={[styles.label, { color: colors.textSecondaryLight }]}>Tipo de vehículo</Text>
			<View style={{ gap: Spacing.sm }}>
				{VEHICLE_TYPES.map((t) => {
					const active = form.type === t;
					return (
						<TouchableOpacity
							key={t}
							style={[
								styles.option,
								{ borderColor: colors.borderLight, backgroundColor: colors.surfaceLight },
								active && { borderColor: colors.driverBg, backgroundColor: colors.infoLight },
							]}
							onPress={() => setForm((f) => ({ ...f, type: t }))}
							disabled={busy}
							activeOpacity={0.8}
						>
							<Ionicons
								name={VEHICLE_ICONS[t]}
								size={26}
								color={active ? colors.driverBg : colors.textSecondaryLight}
							/>
							<View style={{ flex: 1 }}>
								<Text style={[styles.name, { color: colors.textPrimaryLight }]}>{VEHICLE_LABELS[t]}</Text>
								<Text style={{ color: colors.textSecondaryLight, fontSize: FontSize.sm }}>
									{VEHICLE_DESCRIPTIONS[t]}
								</Text>
							</View>
							{active && <Ionicons name="checkmark-circle" size={22} color={colors.driverBg} />}
						</TouchableOpacity>
					);
				})}
			</View>
			<InputField label="Marca" placeholder="Ej. Nissan" value={form.brand}
				onChangeText={(v) => setForm((f) => ({ ...f, brand: v }))} editable={!busy} showLabel />
			<InputField label="Modelo" placeholder="Ej. NP300" value={form.model}
				onChangeText={(v) => setForm((f) => ({ ...f, model: v }))} editable={!busy} showLabel />
			<InputField label="Color" placeholder="Ej. Blanca" value={form.color}
				onChangeText={(v) => setForm((f) => ({ ...f, color: v }))} editable={!busy} showLabel />
			{form.type !== "bicycle" && (
				<InputField label="Placa" placeholder="ABC-123" value={form.plate} autoCapitalize="characters"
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
		borderWidth: 1.5,
		borderRadius: BorderRadius.lg,
		padding: Spacing.md,
	},
	name: { fontSize: FontSize.md, fontWeight: FontWeight.bold },
});
