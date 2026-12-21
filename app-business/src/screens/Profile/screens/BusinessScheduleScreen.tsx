import { StickyFooter } from "@coco/shared/components/StickyFooter";
import { SoftKeyboardAvoidingView } from "@coco/shared/components/SoftKeyboardAvoidingView";
import { FieldError } from "@coco/shared/components/FieldError";
import { useFormErrors } from "@coco/shared/hooks/useFormErrors";
import React, { useState } from "react";
import { KeyboardAwareScrollView } from "react-native-keyboard-aware-scroll-view";
import {
	View,
	StyleSheet,
	TouchableOpacity,
} from "react-native";
import { Text } from "@coco/shared/components/Typography";
import { useTheme } from "@coco/shared/hooks/useTheme";
import { FontSize, FontWeight } from "@coco/shared/config/theme";
import { useFormKeys } from "@coco/shared/hooks/useFormKeys";
import { useBusiness } from "@coco/shared/hooks/supabase";
import { useIsOwner } from "@coco/shared/hooks/useStaffAccess";
import type { OpeningDay } from "@coco/shared/core/entities";
import {
	TIMEZONE_OPTIONS,
	formatTimeInput,
	isValidTime,
} from "@/screens/Profile/utils/time";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import {
	PrimaryButton,
	ScreenHeader,
	InputField,
	CustomDropdown,
	ToggleField,
} from "@coco/shared/components";

export const BusinessScheduleScreen = ({ route, navigation }: any) => {
	const { business } = route.params || {};
	const keys = useFormKeys();
	const validation = useFormErrors();
	const { colors } = useTheme();
	const insets = useSafeAreaInsets();

	const { updateBusiness, setBusinessHours } = useBusiness();
	const isOwner = useIsOwner();
	const [loading, setLoading] = useState(false);
	const borderColor = colors.borderLight;

	const [hours, setHours] = useState<OpeningDay[]>(business.openingHours);
	const [timezone, setTimezone] = useState<string>(business.timezone);
	const [autoSchedule, setAutoSchedule] = useState<boolean>(
		business.autoSchedule,
	);

	const toggleDayClosed = (dayIndex: number) => {
		setHours((prev) =>
			prev.map((h) =>
				h.day === dayIndex ? { ...h, isClosed: !h.isClosed } : h,
			),
		);
	};

	const setTime = (
		dayIndex: number,
		field: "open" | "close",
		raw: string,
	) => {
		setHours((prev) =>
			prev.map((h) =>
				h.day === dayIndex
					? { ...h, [field]: formatTimeInput(raw) }
					: h,
			),
		);
	};

	const isValid = hours.every(
		(h) =>
			h.isClosed ||
			(isValidTime(h.open) && isValidTime(h.close) && h.open !== h.close),
	);
	// Último día abierto: su campo de salida cierra el teclado.
	const lastOpenDay = hours.reduce((max, h) => (h.isClosed ? max : Math.max(max, h.day)), -1);

	const { errorOf, validate } = validation.check({ hours: !isValid && "Revisa las horas de los días abiertos" });

	const handleSave = async () => {
		if (!validate()) return;
		setLoading(true);
		try {
			// La zona horaria es dato del negocio (solo el dueño); el horario lo puede guardar un trabajador con permiso.
			if (isOwner && timezone !== business.timezone) {
				await updateBusiness(business.id, {
					openingHours: hours,
					timezone,
					autoSchedule,
				});
			} else {
				await setBusinessHours(business.id, hours, autoSchedule);
			}
			navigation.goBack();
		} catch {
			validation.notice.show("error", "No se pudo guardar el horario.");
		} finally {
			setLoading(false);
		}
	};

	return (
		<SoftKeyboardAvoidingView style={{ flex: 1, backgroundColor: colors.backgroundLight }}>
			<ScreenHeader
				title="Horarios de Atención"
				onBack={() => navigation.goBack()}
				fontSizeTitle={FontSize.xl}
			/>

			<KeyboardAwareScrollView
				style={{ flex: 1 }}
				contentContainerStyle={styles.scrollContent}
				keyboardShouldPersistTaps="handled"
				enableOnAndroid={true}
				extraScrollHeight={16}
				showsVerticalScrollIndicator={false}
			>
				<ToggleField
					label="Abrir y cerrar automáticamente"
					value={autoSchedule}
					onValueChange={setAutoSchedule}
					activeDescription="Tu negocio se abre y cierra solo según este horario. Si lo abres o cierras a mano, se respeta hasta el siguiente cambio del horario."
					inactiveDescription="Tú abres y cierras el negocio con el interruptor del inicio."
				/>

				<Text
					style={[styles.tzLabel, { color: colors.textPrimaryLight }]}
				>
					Zona horaria
				</Text>
				{isOwner ? (
					<CustomDropdown
						options={TIMEZONE_OPTIONS}
						value={timezone}
						onChange={(value) => value && setTimezone(value)}
						colors={colors}
					/>
				) : (
					<Text style={{ color: colors.textSecondaryLight }}>
						{TIMEZONE_OPTIONS.find((o: any) => o.value === timezone)?.label ?? timezone}
					</Text>
				)}
				<Text
					style={[
						styles.tzHint,
						{ color: colors.textSecondaryLight },
					]}
				>
					También se usa para los horarios de tus repartidores.
				</Text>

				<View
					style={[
						styles.hoursContainer,
						{
							backgroundColor: colors.surfaceLight,
							borderColor: colors.borderLight,
						},
					]}
				>
					{hours.map((dayItem) => {
						const daysOfWeek = [
							"Dom",
							"Lun",
							"Mar",
							"Mié",
							"Jue",
							"Vie",
							"Sáb",
						];
						return (
							<View
								key={dayItem.day}
								style={[
									styles.dayRow,
									{ borderBottomColor: colors.borderLight },
								]}
							>
								<Text
									style={[
										styles.dayName,
										{ color: colors.textPrimaryLight },
									]}
								>
									{daysOfWeek[dayItem.day]}
								</Text>

								<TouchableOpacity
									style={[
										styles.closedBadge,
										dayItem.isClosed && {
											backgroundColor: colors.errorLight,
										},
									]}
									onPress={() => toggleDayClosed(dayItem.day)}
								>
									<Text
										style={{
											color: dayItem.isClosed
												? colors.error
												: colors.textSecondaryLight,
											fontSize: 12,
											fontWeight: "bold",
										}}
									>
										{dayItem.isClosed
											? "CERRADO"
											: "ABIERTO"}
									</Text>
								</TouchableOpacity>

								{!dayItem.isClosed && (
									<View style={styles.times}>
										<InputField
											value={dayItem.open}
											onChangeText={(t) =>
												setTime(dayItem.day, "open", t)
											}
											keyboardType="number-pad"
											maxLength={5}
											{...keys.next(dayItem.day * 2)}
											flush
											height={32}
											boxStyle={styles.timeBox}
											style={styles.timeText}
											invalid={!isValidTime(dayItem.open)}
										/>
										<Text
											style={{
												color: colors.textSecondaryLight,
											}}
										>
											-
										</Text>
										<InputField
											value={dayItem.close}
											onChangeText={(t) =>
												setTime(dayItem.day, "close", t)
											}
											keyboardType="number-pad"
											maxLength={5}
											{...(dayItem.day === lastOpenDay ? keys.last(dayItem.day * 2 + 1, handleSave, loading) : keys.next(dayItem.day * 2 + 1))}
											flush
											height={32}
											boxStyle={styles.timeBox}
											style={styles.timeText}
											invalid={!isValidTime(dayItem.close)}
										/>
									</View>
								)}
							</View>
						);
					})}
				</View>
				<FieldError flush message={errorOf("hours")} />
			</KeyboardAwareScrollView>
			<StickyFooter notice={validation.notice}
				style={[
					styles.bottomContainer,
					{
						borderTopColor: borderColor,
						backgroundColor: colors.backgroundLight,
					},
				]}
			>
				<PrimaryButton
					title="Guardar Cambios"
					onPress={handleSave}
					loading={loading}
					marginBottom={Math.max(insets.bottom, 12)}
				/>
			</StickyFooter>
		</SoftKeyboardAvoidingView>
	);
};

const styles = StyleSheet.create({
	scrollContent: {
		paddingHorizontal: 16,
		paddingBottom: 20,
	},
	sectionHeader: {
		flexDirection: "row",
		alignItems: "center",
		marginBottom: 15,
		marginTop: 10,
		gap: 8,
	},
	sectionTitle: {
		fontSize: FontSize.lg,
		fontWeight: FontWeight.bold,
	},
	switchRow: {
		flexDirection: "row",
		justifyContent: "space-between",
		alignItems: "center",
		padding: 12,
		borderRadius: 8,
		marginBottom: 15,
	},
	switchLabel: {
		fontSize: FontSize.md,
		fontWeight: FontWeight.semibold,
	},
	tzLabel: {
		fontSize: FontSize.md,
		fontWeight: FontWeight.bold,
		marginTop: 10,
		marginBottom: 6,
	},
	tzHint: { fontSize: FontSize.sm, marginTop: 6, marginBottom: 15 },
	times: { flexDirection: "row", alignItems: "center", gap: 6 },
	timeBox: { width: 62 },
	timeText: { textAlign: "center", paddingHorizontal: 0, fontSize: 13 },
	hoursContainer: {
		borderWidth: 1,
		borderRadius: 8,
		overflow: "hidden",
	},
	dayRow: {
		flexDirection: "row",
		justifyContent: "space-between",
		alignItems: "center",
		paddingVertical: 10,
		paddingHorizontal: 12,
		borderBottomWidth: 1,
	},
	dayName: {
		fontWeight: FontWeight.bold,
		width: 40,
	},
	closedBadge: {
		paddingVertical: 4,
		paddingHorizontal: 8,
		borderRadius: 4,
	},
	bottomContainer: {
		padding: 16,
		borderTopWidth: 1,
	},
});
