import { StickyFooter } from "@coco/shared/components/StickyFooter";
import { SoftKeyboardAvoidingView } from "@coco/shared/components/SoftKeyboardAvoidingView";
import { FieldError } from "@coco/shared/components/FieldError";
import { useFormErrors } from "@coco/shared/hooks/useFormErrors";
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
import {
	BorderRadius,
	FontSize,
	FontWeight,
	Spacing,
} from "@coco/shared/config/theme";
import {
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
	const { drivers, fetchDrivers, updateDriver } = useBusinessDrivers();

	const driver = drivers.find((d) => d.id === params.linkId);

	const [paused, setPaused] = useState(false);
	const [schedule, setSchedule] = useState<WeeklySchedule | null>(null);
	const [saving, setSaving] = useState(false);
	const [loaded, setLoaded] = useState(false);
	const validation = useFormErrors();

	useEffect(() => {
		fetchDrivers();
	}, [fetchDrivers]);

	// Se llenan los campos una sola vez, cuando llega el vínculo.
	useEffect(() => {
		if (!driver || loaded) return;
		setPaused(driver.paused);
		setSchedule(driver.schedule);
		setLoaded(true);
	}, [driver, loaded]);

	const { errorOf, validate } = validation.check({ schedule: !isScheduleValid(schedule) && "Revisa días y horas (formato 24 h)" });

	const handleSave = async () => {
		if (!driver || !validate()) return;
		setSaving(true);
		try {
			await updateDriver(
				driver.id,
				paused,
				schedule
					? { ...schedule, days: [...schedule.days].sort() }
					: null,
			);
			navigation.goBack();
		} catch {
			validation.notice.show("error", "No se pudieron guardar los cambios.");
		} finally {
			setSaving(false);
		}
	};

	return (
		<SoftKeyboardAvoidingView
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
				<ScreenHeader step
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
					activeDescription="No recibirá pedidos que le asignes. Sigue en tu lista."
					inactiveDescription="Disponible para recibir pedidos."
				/>
				<WeeklyScheduleField
					label="Horario fijo"
					value={schedule}
					onChange={setSchedule}
					activeDescription="Solo recibe pedidos dentro de este horario. Fuera de él puede trabajar como independiente si lo activa."
					inactiveDescription="Sin horario: siempre está de turno contigo."
				/>
				<FieldError flush message={errorOf("schedule")} />

			</ScrollView>
			<StickyFooter notice={validation.notice} bar>
				<PrimaryButton
					title="Guardar"
					onPress={handleSave}
					loading={saving}
					disabled={!driver}
					style={styles.button}
				/>
			</StickyFooter>
		</SoftKeyboardAvoidingView>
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
