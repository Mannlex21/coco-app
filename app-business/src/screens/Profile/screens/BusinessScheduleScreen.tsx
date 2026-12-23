import { StickyFooter } from "@coco/shared/components/StickyFooter";
import { SoftKeyboardAvoidingView } from "@coco/shared/components/SoftKeyboardAvoidingView";
import { FieldError } from "@coco/shared/components/FieldError";
import { useFormErrors } from "@coco/shared/hooks/useFormErrors";
import React, { useState } from "react";
import { FormScrollView } from "@coco/shared/components/FormScrollView";
import {
	View,
	StyleSheet,
} from "react-native";
import { Text } from "@coco/shared/components/Typography";
import { useTheme } from "@coco/shared/hooks/useTheme";
import { FontSize, FontWeight, Spacing, BorderRadius } from "@coco/shared/config/theme";
import { useBusiness } from "@coco/shared/hooks/supabase";
import { useIsOwner } from "@coco/shared/hooks/useStaffAccess";
import type { OpeningDay } from "@coco/shared/core/entities";
import {
	TIMEZONE_OPTIONS,
	isValidTime,
} from "@/screens/Profile/utils/time";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import {
	PrimaryButton,
	ScreenHeader,
	CustomDropdown,
	ToggleField,
} from "@coco/shared/components";
import { TimeSelect } from "@coco/shared/components/TimeSelect";
import { SegmentedChoice } from "@coco/shared/components/SegmentedChoice";
import { isAllDay } from "@coco/shared/core/entities/Business";

type DayMode = "hours" | "all" | "closed";
const DAY_MODES: { value: DayMode; label: string }[] = [
	{ value: "hours", label: "Con horario" },
	{ value: "all", label: "24 horas" },
	{ value: "closed", label: "Cerrado" },
];

export const BusinessScheduleScreen = ({ route, navigation }: any) => {
	const { business } = route.params || {};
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

	const setMode = (dayIndex: number, mode: DayMode) => {
		setHours((prev) =>
			prev.map((h) => {
				if (h.day !== dayIndex) return h;
				if (mode === "closed") return { ...h, isClosed: true };
				if (mode === "all") return { ...h, isClosed: false, open: "00:00", close: "00:00" };
				// Al salir de 24 horas vuelve un horario normal.
				return { ...h, isClosed: false, ...(isAllDay(h) && { open: "09:00", close: "22:00" }) };
			}),
		);
	};

	const setTime = (
		dayIndex: number,
		field: "open" | "close",
		value: string,
	) => {
		setHours((prev) =>
			prev.map((h) =>
				h.day === dayIndex
					? { ...h, [field]: value }
					: h,
			),
		);
	};

	const isValid = hours.every(
		(h) =>
			h.isClosed ||
			(isValidTime(h.open) && isValidTime(h.close) && (h.open !== h.close || isAllDay(h))),
	);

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

			<FormScrollView
				style={{ flex: 1 }}
				contentContainerStyle={styles.scrollContent}
				keyboardShouldPersistTaps="handled"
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

				<View style={styles.hoursContainer}>
					{hours.map((dayItem) => {
						const daysOfWeek = [
							"Domingo",
							"Lunes",
							"Martes",
							"Miércoles",
							"Jueves",
							"Viernes",
							"Sábado",
						];
						return (
							<View
								key={dayItem.day}
								style={[styles.dayCard, { backgroundColor: colors.surfaceLight, borderColor: colors.borderLight }]}
							>
								<Text style={[styles.dayName, { color: colors.textPrimaryLight }]}>
									{daysOfWeek[dayItem.day]}
								</Text>
								<SegmentedChoice<DayMode>
									value={dayItem.isClosed ? "closed" : isAllDay(dayItem) ? "all" : "hours"}
									options={DAY_MODES}
									onChange={(mode) => setMode(dayItem.day, mode)}
								/>

								{!dayItem.isClosed && !isAllDay(dayItem) && (
									<View style={styles.times}>
										<View style={styles.time}>
											<TimeSelect
												title="Abre a las"
												value={dayItem.open}
												onChange={(t) => setTime(dayItem.day, "open", t)}
											/>
										</View>
										<Text style={{ color: colors.textSecondaryLight }}>-</Text>
										<View style={styles.time}>
											<TimeSelect
												title="Cierra a las"
												value={dayItem.close}
												onChange={(t) => setTime(dayItem.day, "close", t)}
											/>
										</View>
									</View>
								)}
							</View>
						);
					})}
				</View>
				<FieldError flush message={errorOf("hours")} />
			</FormScrollView>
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
	times: { flexDirection: "row", alignItems: "center", gap: Spacing.sm },
	time: { flex: 1 },
	hoursContainer: { gap: Spacing.sm },
	dayCard: {
		gap: Spacing.sm,
		padding: Spacing.md,
		borderWidth: 1,
		borderRadius: BorderRadius.lg,
	},
	dayName: {
		fontWeight: FontWeight.bold,
	},
	bottomContainer: {
		padding: 16,
		borderTopWidth: 1,
	},
});
