import { useState } from "react";
import {
	View,
	Text,
	StyleSheet,
	ScrollView,
	TouchableOpacity,
	ActivityIndicator,
} from "react-native";
import { KeyboardAwareScrollView } from "react-native-keyboard-aware-scroll-view";
import { Ionicons } from "@expo/vector-icons";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useTheme } from "@coco/shared/hooks/useTheme";
import { useDialog } from "@coco/shared/providers";
import { VEHICLE_LABELS } from "@coco/shared/constants";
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
import {
	useVehicles,
	type Vehicle,
	type VehicleForm,
} from "@/hooks/useVehicles";

const EMPTY: VehicleForm = { type: "motorcycle", brand: "", model: "", color: "", plate: "" };
const TYPES = Object.keys(VEHICLE_LABELS) as VehicleType[];
const ICONS: Record<VehicleType, keyof typeof Ionicons.glyphMap> = {
	bicycle: "bicycle-outline",
	motorcycle: "speedometer-outline",
	car: "car-outline",
	pickup: "car-sport-outline",
	van: "bus-outline",
	truck: "cube-outline",
};

export const VehiclesScreen = ({ navigation }: any) => {
	const { colors } = useTheme();
	const insets = useSafeAreaInsets();
	const { showDialog } = useDialog();
	const { vehicles, loaded, save, setActive, remove } = useVehicles();
	// null = lista; "new" = alta; Vehicle = edición.
	const [editing, setEditing] = useState<Vehicle | "new" | null>(null);
	const [form, setForm] = useState<VehicleForm>(EMPTY);
	const [busy, setBusy] = useState(false);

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
				? EMPTY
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
		showDialog({
			title: "Borrar vehículo",
			message: `¿Quitar ${VEHICLE_LABELS[v.type]}${v.plate ? ` (${v.plate})` : ""} de tu cuenta?`,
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
					<Text style={[styles.label, { color: colors.textSecondaryLight }]}>Tipo</Text>
					<View style={styles.chips}>
						{TYPES.map((t) => {
							const active = form.type === t;
							return (
								<TouchableOpacity
									key={t}
									style={[
										styles.chip,
										{ borderColor: colors.borderLight, backgroundColor: colors.surfaceLight },
										active && { backgroundColor: colors.driverBg, borderColor: colors.driverBg },
									]}
									onPress={() => setForm((f) => ({ ...f, type: t }))}
									disabled={busy}
								>
									<Text style={{ color: active ? "#FFFFFF" : colors.textSecondaryLight }}>
										{VEHICLE_LABELS[t]}
									</Text>
								</TouchableOpacity>
							);
						})}
					</View>
					<Text style={{ color: colors.textSecondaryLight, fontSize: FontSize.xs }}>
						Los fletes y mudanzas piden camioneta o más grande.
					</Text>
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
						Puedes tener varios vehículos, pero solo uno en uso a la vez: el que elijas decide
						qué pedidos te ofrecemos.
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
							<Ionicons name={ICONS[v.type]} size={26} color={colors.driverBg} />
							<View style={{ flex: 1 }}>
								<Text style={[styles.name, { color: colors.textPrimaryLight }]}>
									{VEHICLE_LABELS[v.type]}
									{v.brand ? ` · ${v.brand}` : ""}
									{v.model ? ` ${v.model}` : ""}
								</Text>
								<Text style={{ color: colors.textSecondaryLight, fontSize: FontSize.sm }}>
									{[v.color, v.plate].filter(Boolean).join(" · ") || "Sin más datos"}
								</Text>
							</View>
							{v.isActive && (
								<Text style={{ color: colors.driverBg, fontWeight: FontWeight.bold, fontSize: FontSize.xs }}>
									EN USO
								</Text>
							)}
						</View>
						<View style={styles.row}>
							{!v.isActive && (
								<TouchableOpacity disabled={busy} onPress={() => run(() => setActive(v.id))}>
									<Text style={{ color: colors.driverBg, fontWeight: FontWeight.semibold }}>Usar este</Text>
								</TouchableOpacity>
							)}
							<TouchableOpacity disabled={busy} onPress={() => open(v)}>
								<Text style={{ color: colors.textSecondaryLight, fontWeight: FontWeight.semibold }}>Editar</Text>
							</TouchableOpacity>
							<TouchableOpacity disabled={busy} onPress={() => handleDelete(v)}>
								<Text style={{ color: colors.error, fontWeight: FontWeight.semibold }}>Borrar</Text>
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
	chip: { paddingVertical: 8, paddingHorizontal: 16, borderRadius: 20, borderWidth: 1 },
	card: { borderWidth: 1.5, borderRadius: BorderRadius.lg, padding: Spacing.md, gap: Spacing.sm },
	row: { flexDirection: "row", alignItems: "center", gap: Spacing.md },
	name: { fontSize: FontSize.md, fontWeight: FontWeight.bold },
});
