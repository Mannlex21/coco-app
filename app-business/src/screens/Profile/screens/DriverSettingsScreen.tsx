import { useEffect, useState } from "react";
import {
	View,
	Text,
	StyleSheet,
	ScrollView,
	TouchableOpacity,
} from "react-native";
import { useNavigation, useRoute } from "@react-navigation/native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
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
	InputField,
	PrimaryButton,
	ScreenHeader,
	ToggleField,
} from "@coco/shared/components";
import { WEEK_DAYS } from "@/screens/Profile/utils/driverSchedule";
import { formatTimeInput, isValidTime } from "@/screens/Profile/utils/time";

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
	const [fixed, setFixed] = useState(false);
	const [days, setDays] = useState<number[]>([1, 2, 3, 4, 5]);
	const [start, setStart] = useState("09:00");
	const [end, setEnd] = useState("17:00");
	const [saving, setSaving] = useState(false);
	const [loaded, setLoaded] = useState(false);

	useEffect(() => {
		fetchDrivers();
	}, [fetchDrivers]);

	// Se llenan los campos una sola vez, cuando llega el vínculo.
	useEffect(() => {
		if (!driver || loaded) return;
		setPaused(driver.paused);
		if (driver.schedule) {
			setFixed(true);
			setDays(driver.schedule.days);
			setStart(driver.schedule.start);
			setEnd(driver.schedule.end);
		}
		setLoaded(true);
	}, [driver, loaded]);

	const toggleDay = (value: number) =>
		setDays((prev) =>
			prev.includes(value)
				? prev.filter((d) => d !== value)
				: [...prev, value],
		);

	const timesValid = isValidTime(start) && isValidTime(end) && start !== end;
	const canSave = !fixed || (days.length > 0 && timesValid);

	const handleSave = async () => {
		if (!driver) return;
		setSaving(true);
		try {
			await updateDriver(
				driver.id,
				paused,
				fixed ? { days: [...days].sort(), start, end } : null,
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
				<ToggleField
					label="Horario fijo"
					value={fixed}
					onValueChange={setFixed}
					activeDescription="Solo recibe pedidos dentro de este horario. Fuera de él puede trabajar como independiente si lo activa."
					inactiveDescription="Sin horario: siempre está de turno contigo."
				/>

				{fixed && (
					<View style={styles.schedule}>
						<View style={styles.days}>
							{WEEK_DAYS.map((d) => {
								const on = days.includes(d.value);
								return (
									<TouchableOpacity
										key={d.value}
										onPress={() => toggleDay(d.value)}
										activeOpacity={0.7}
										style={[
											styles.day,
											{
												backgroundColor: on
													? colors.businessBg
													: colors.inputBg,
												borderColor: on
													? colors.businessBg
													: colors.borderLight,
											},
										]}
									>
										<Text
											style={[
												styles.dayText,
												{
													color: on
														? "#FFFFFF"
														: colors.textSecondaryLight,
												},
											]}
										>
											{d.label}
										</Text>
									</TouchableOpacity>
								);
							})}
						</View>
						<View style={styles.times}>
							<View style={styles.time}>
								<InputField
									label="Entrada"
									value={start}
									onChangeText={(t) =>
										setStart(formatTimeInput(t))
									}
									placeholder="09:00"
									keyboardType="number-pad"
									maxLength={5}
								/>
							</View>
							<View style={styles.time}>
								<InputField
									label="Salida"
									value={end}
									onChangeText={(t) =>
										setEnd(formatTimeInput(t))
									}
									placeholder="17:00"
									keyboardType="number-pad"
									maxLength={5}
								/>
							</View>
						</View>
						<Text
							style={[
								styles.hint,
								{ color: colors.textSecondaryLight },
							]}
						>
							Formato 24 horas. Si la salida es menor que la
							entrada, el turno cruza la medianoche. Se usa la
							zona horaria de tu negocio (Horarios de atención).
						</Text>
					</View>
				)}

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
