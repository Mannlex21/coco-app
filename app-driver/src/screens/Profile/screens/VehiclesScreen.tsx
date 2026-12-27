import { AppSwitch } from "@coco/shared/components/AppSwitch";
import { SoftKeyboardAvoidingView } from "@coco/shared/components/SoftKeyboardAvoidingView";
import { StickyFooter } from "@coco/shared/components/StickyFooter";
import { FloatingSaveButton, useSaveButtonClearance } from "@coco/shared/components/FloatingSaveButton";
import { useIsTablet } from "@coco/shared/hooks/useIsTablet";
import { useNotice } from "@coco/shared/components/StickyFooter";
import { useState } from "react";
import {
	View,
	StyleSheet,
	ScrollView,
	TouchableOpacity,
	ActivityIndicator,
} from "react-native";
import { Text } from "@coco/shared/components/Typography";
import { FormScrollView } from "@coco/shared/components/FormScrollView";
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
	const tablet = useIsTablet();
	const clearance = useSaveButtonClearance();
	const { showDialog } = useDialog();
	const { vehicles, loaded, save, setActive, remove } = useVehicles();
	const { vehicle, vehicleLabel } = useCatalogs();
	// null = lista; "new" = alta; Vehicle = edición.
	const [editing, setEditing] = useState<Vehicle | "new" | null>(null);
	const [form, setForm] = useState<VehicleForm>(EMPTY_VEHICLE);
	const [busy, setBusy] = useState(false);
	const notice = useNotice();
	const activeCount = vehicles.filter((v) => v.isActive).length;

	const run = async (action: () => Promise<void>) => {
		setBusy(true);
		try {
			await action();
		} catch (error: any) {
			notice.show("error", error?.message ?? "No se pudo completar. Inténtalo de nuevo.");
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
			<SoftKeyboardAvoidingView style={{ flex: 1, backgroundColor: colors.backgroundLight }}>
				<ScreenHeader
					title={editing === "new" ? "Nuevo vehículo" : "Editar vehículo"}
					step
					onBack={() => setEditing(null)}
					fontSizeTitle={FontSize.xl}
				/>
				<FormScrollView
					contentContainerStyle={[styles.content, { paddingBottom: insets.bottom + Spacing.xl }]}
				>
					<VehicleFormFields form={form} setForm={setForm} busy={busy} />
				</FormScrollView>
			<StickyFooter notice={notice} bar>
				<PrimaryButton title="Guardar vehículo" loading={busy} onPress={handleSave} />
			</StickyFooter>
			</SoftKeyboardAvoidingView>
		);
	}

	return (
		<View style={{ flex: 1, backgroundColor: colors.backgroundLight }}>
			<ScreenHeader title="Mis vehículos" onBack={() => navigation.goBack()} fontSizeTitle={FontSize.xl} />
			<ScrollView contentContainerStyle={[styles.content, { paddingBottom: tablet ? clearance : insets.bottom + Spacing.xl }]}>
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
										<AppSwitch
											value={v.isActive}
											disabled={busy || (v.isActive && activeCount === 1)}
											onValueChange={(on) => run(() => setActive(v.id, on))}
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
				{!tablet && <PrimaryButton title="Agregar vehículo" onPress={() => open("new")} />}
			</ScrollView>
			{tablet && <FloatingSaveButton notice={notice} title="Agregar vehículo" onPress={() => open("new")} />}
		</View>
	);
};

const styles = StyleSheet.create({
	content: { padding: Spacing.md, gap: Spacing.md },
	chips: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
	card: { borderWidth: 1, borderRadius: BorderRadius.lg, padding: Spacing.md },
	row: { flexDirection: "row", alignItems: "center", gap: Spacing.sm },
	name: { fontSize: FontSize.md, fontWeight: FontWeight.bold },
	activeRow: { flexDirection: "row", alignItems: "center", gap: Spacing.sm, marginTop: 4 },
});
