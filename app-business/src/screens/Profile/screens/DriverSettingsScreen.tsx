import { useEffect, useState } from "react";
import {
	View,
	StyleSheet,
	ScrollView,
	TouchableOpacity,
} from "react-native";
import { Text } from "@coco/shared/components/Typography";
import { useNavigation, useRoute } from "@react-navigation/native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import type { WeeklySchedule } from "@coco/shared/core/entities";
import { useTheme } from "@coco/shared/hooks/useTheme";
import { useBusinessDrivers } from "@coco/shared/hooks/supabase/useBusinessDrivers";
import { useDialog } from "@coco/shared/providers";
import {
	BorderRadius,
	FontSize,
	FontWeight,
	Spacing,
} from "@coco/shared/config/theme";
import {
	NumberStepper,
	PrimaryButton,
	ScreenHeader,
	ToggleField,
} from "@coco/shared/components";
import {
	WeeklyScheduleField,
	isScheduleValid,
} from "@/components/WeeklyScheduleField";

const ALL_DAYS = [1, 2, 3, 4, 5, 6, 0];

export const DriverSettingsScreen = () => {
	const { colors } = useTheme();
	const navigation = useNavigation();
	const { params } = useRoute<any>();
	const insets = useSafeAreaInsets();
	const { showDialog } = useDialog();
	const { drivers, fetchDrivers, updateDriver } = useBusinessDrivers();

	const driver = drivers.find((d) => d.id === params.linkId);

	const [paused, setPaused] = useState(false);
	const [schedule, setSchedule] = useState<WeeklySchedule | null>(null);
	const [maxOrders, setMaxOrders] = useState(1);
	const [saving, setSaving] = useState(false);
	const [loaded, setLoaded] = useState(false);

	useEffect(() => {
		fetchDrivers();
	}, [fetchDrivers]);

	// Se llenan los campos una sola vez, cuando llega el vínculo.
	useEffect(() => {
		if (!driver || loaded) return;
		setPaused(driver.paused);
		setSchedule(driver.schedule);
		setMaxOrders(driver.maxActiveOrders);
		setLoaded(true);
	}, [driver, loaded]);

	const canSave = isScheduleValid(schedule);

	const handleSave = async () => {
		if (!driver) return;
		setSaving(true);
		try {
			await updateDriver(
				driver.id,
				paused,
				schedule
					? { ...schedule, days: [...schedule.days].sort() }
					: null,
				maxOrders,
			);
			navigation.goBack();
		} catch {
			showDialog({
				title: "Error",
				message: "No se pudieron guardar los cambios.",
				intent: "error",
			});
		} finally {
			setSaving(false);
		}
	};

	return (
		<View
			style={[
				styles.container,
				{ backgroundColor: colors.backgroundLight },
			]}
		>
			<View
				style={{
					borderBottomWidth: StyleSheet.hairlineWidth,
					borderBottomColor: colors.borderLight,
				}}
			>
				<ScreenHeader
					title={driver?.name ?? "Repartidor"}
					onBack={() => navigation.goBack()}
					fontSizeTitle={FontSize.xl}
				/>
			</View>

			<ScrollView
				contentContainerStyle={[
					styles.content,
					{ paddingBottom: insets.bottom + Spacing.lg },
				]}
				keyboardShouldPersistTaps="handled"
			>
				<ToggleField
					label="Pausar repartidor"
					value={paused}
					onValueChange={setPaused}
					activeDescription="No recibirá pedidos asignados por ti ni en automático. Sigue en tu lista."
					inactiveDescription="Disponible para recibir pedidos."
				/>
				<WeeklyScheduleField
					label="Horario fijo"
					value={schedule}
					onChange={setSchedule}
					activeDescription="Solo recibe pedidos dentro de este horario. Fuera de él puede trabajar como independiente si lo activa."
					inactiveDescription="Sin horario: siempre está de turno contigo."
				/>

				<NumberStepper
					label="Pedidos a la vez"
					description="Máximo de pedidos en curso que recibe en automático mientras está de turno contigo. Tú puedes asignarle más a mano."
					value={maxOrders}
					min={1}
					max={10}
					onChange={setMaxOrders}
				/>

				<PrimaryButton
					title="Guardar"
					onPress={handleSave}
					loading={saving}
					disabled={!driver || !canSave}
					style={styles.button}
				/>
			</ScrollView>
		</View>
	);
};

const styles = StyleSheet.create({
	container: { flex: 1 },
	content: {
		paddingHorizontal: Spacing.lg,
		paddingTop: Spacing.lg,
	},
	schedule: { marginTop: Spacing.lg },
	days: { flexDirection: "row", justifyContent: "space-between" },
	day: {
		width: 42,
		height: 42,
		borderRadius: BorderRadius.md,
		borderWidth: 1,
		alignItems: "center",
		justifyContent: "center",
	},
	dayText: { fontSize: FontSize.md, fontWeight: FontWeight.bold },
	times: { flexDirection: "row", gap: Spacing.md, marginTop: Spacing.sm },
	time: { flex: 1 },
	hint: { fontSize: FontSize.sm, marginTop: Spacing.sm },
	button: { marginTop: Spacing.xl },
});
