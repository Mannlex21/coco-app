import { useState } from "react";
import {
	View,
	StyleSheet,
	ScrollView,
	Switch,
	TouchableOpacity,
	ActivityIndicator,
} from "react-native";
import { Text } from "@coco/shared/components/Typography";
import { KeyboardAwareScrollView } from "react-native-keyboard-aware-scroll-view";
import { Ionicons } from "@expo/vector-icons";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useTheme } from "@coco/shared/hooks/useTheme";
import { useDialog } from "@coco/shared/providers";
import { useCatalogs } from "@coco/shared/hooks/supabase";
import type { VehicleType } from "@coco/shared/core/entities";
import {
	BorderRadius,
	FontSize,
	FontWeight,
	Spacing,
} from "@coco/shared/config/theme";
import {
	EmptyState,
	InputField,
	PrimaryButton,
	ScreenHeader,
} from "@coco/shared/components";
import { EMPTY_VEHICLE, vehicleIcon, VehicleFormFields } from "@/components/VehicleFormFields";
import {
	useVehicles,
	type Vehicle,
	type VehicleForm,
} from "@/hooks/useVehicles";

export const VehiclesScreen = ({ navigation }: any) => {
	const { colors } = useTheme();
	const insets = useSafeAreaInsets();
	const { showDialog } = useDialog();
	const { vehicles, loaded, save, setActive, remove } = useVehicles();
	const { vehicle, vehicleLabel } = useCatalogs();
	// null = lista; "new" = alta; Vehicle = edición.
	const [editing, setEditing] = useState<Vehicle | "new" | null>(null);
	const [form, setForm] = useState<VehicleForm>(EMPTY_VEHICLE);
	const [busy, setBusy] = useState(false);
	const activeCount = vehicles.filter((v) => v.isActive).length;

	const run = async (action: () => Promise<void>) => {
		setBusy(true);
		try {
			await action();
		} catch (error: any) {
			showDialog({
				title: "No se pudo completar",
				message: error?.message ?? "Inténtalo de nuevo.",
				intent: "error",
			});
		} finally {
			setBusy(false);
		}
	};

	const open = (v: Vehicle | "new") => {
		setForm(
			v === "new"
				? EMPTY_VEHICLE
				: {
						type: v.type,
						brand: v.brand ?? "",
						model: v.model ?? "",
						color: v.color ?? "",
						plate: v.plate ?? "",
					},
		);
		setEditing(v);
	};

	const handleSave = () =>
		run(async () => {
			await save(editing === "new" || !editing ? null : editing.id, form);
			setEditing(null);
		});

	const handleDelete = (v: Vehicle) =>
		// El único vehículo no se borra: ni se pregunta, solo se explica.
		vehicles.length <= 1
			? showDialog({
					title: "No se puede borrar",
					message: "Es tu único vehículo. Agrega otro antes de borrarlo, o edítalo si cambiaste de vehículo.",
					intent: "info",
				})
			: showDialog({
			title: "Borrar vehículo",
			message: `¿Quitar ${vehicleLabel(v.type)}${v.plate ? ` (${v.plate})` : ""} de tu cuenta?`,
			type: "options",
			intent: "error",
			onConfirm: () => {
				run(() => remove(v.id));
			},
		});

	if (editing) {
		return (
			<View style={{ flex: 1, backgroundColor: colors.backgroundLight }}>
				<ScreenHeader
					title={editing === "new" ? "Nuevo vehículo" : "Editar vehículo"}
					onBack={() => setEditing(null)}
					fontSizeTitle={FontSize.xl}
				/>
				<KeyboardAwareScrollView
					contentContainerStyle={[styles.content, { paddingBottom: insets.bottom + Spacing.xl }]}
				>
					<VehicleFormFields form={form} setForm={setForm} busy={busy} />
					<PrimaryButton title="Guardar vehículo" loading={busy} onPress={handleSave} />
				</KeyboardAwareScrollView>
			</View>
		);
	}

	return (
		<View style={{ flex: 1, backgroundColor: colors.backgroundLight }}>
			<ScreenHeader title="Mis vehículos" onBack={() => navigation.goBack()} fontSizeTitle={FontSize.xl} />
			<ScrollView contentContainerStyle={[styles.content, { paddingBottom: insets.bottom + Spacing.xl }]}>
				{!loaded && <ActivityIndicator color={colors.driverBg} />}
				{loaded && vehicles.length === 0 && (
					<EmptyState
						isFiltering={false}
						colors={colors}
						title="Aún no registras vehículos"
						description="Registra el que usas para repartir. Con una camioneta o más grande podrás tomar fletes y mudanzas."
					/>
				)}
				{vehicles.length > 1 && (
					<Text style={{ color: colors.textSecondaryLight, fontSize: FontSize.sm }}>
						Activa los vehículos con los que quieres recibir pedidos y desactiva los demás.
						Siempre debe haber al menos uno activo.
					</Text>
				)}
				{vehicles.map((v) => (
					<View
						key={v.id}
						style={[
							styles.card,
							{
								backgroundColor: colors.surfaceLight,
								borderColor: v.isActive ? colors.driverBg : colors.borderLight,
							},
						]}
					>
						<View style={styles.row}>
							<Ionicons name={vehicleIcon(vehicle(v.type)?.icon)} size={26} color={colors.driverBg} />
							<View style={{ flex: 1 }}>
								<Text style={[styles.name, { color: colors.textPrimaryLight }]}>
									{vehicleLabel(v.type)}
									{v.brand ? ` · ${v.brand}` : ""}
									{v.model ? ` ${v.model}` : ""}
								</Text>
								<Text style={{ color: colors.textSecondaryLight, fontSize: FontSize.sm }}>
									{[v.color, v.plate].filter(Boolean).join(" · ") || "Sin más datos"}
								</Text>
								{vehicles.length > 1 && (
									<View style={styles.activeRow}>
										<Switch
											value={v.isActive}
											disabled={busy || (v.isActive && activeCount === 1)}
											onValueChange={(on) => run(() => setActive(v.id, on))}
											trackColor={{ false: colors.borderLight, true: colors.driverBg }}
										/>
										<Text style={{ color: v.isActive ? colors.driverBg : colors.textSecondaryLight, fontWeight: FontWeight.semibold, fontSize: FontSize.sm }}>
											{v.isActive ? "Activo" : "Inactivo"}
										</Text>
									</View>
								)}
							</View>
							<TouchableOpacity disabled={busy} onPress={() => open(v)} hitSlop={10} accessibilityLabel="Editar vehículo">
								<Ionicons name="create-outline" size={20} color={colors.textSecondaryLight} />
							</TouchableOpacity>
							<TouchableOpacity disabled={busy} onPress={() => handleDelete(v)} hitSlop={10} accessibilityLabel="Borrar vehículo">
								<Ionicons name="trash-outline" size={20} color={colors.textSecondaryLight} />
							</TouchableOpacity>
						</View>
					</View>
				))}
				<PrimaryButton title="Agregar vehículo" onPress={() => open("new")} />
			</ScrollView>
		</View>
	);
};

const styles = StyleSheet.create({
	content: { padding: Spacing.md, gap: Spacing.md },
	label: { fontSize: FontSize.sm, fontWeight: FontWeight.semibold },
	chips: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
	chip: { paddingVertical: 8, paddingHorizontal: 16, borderRadius: BorderRadius.md, borderWidth: 1 },
	card: { borderWidth: 1, borderRadius: BorderRadius.lg, padding: Spacing.md },
	row: { flexDirection: "row", alignItems: "center", gap: Spacing.sm },
	name: { fontSize: FontSize.md, fontWeight: FontWeight.bold },
	activeRow: { flexDirection: "row", alignItems: "center", gap: Spacing.sm, marginTop: 4 },
});
