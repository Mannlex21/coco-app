import { StickyFooter } from "@coco/shared/components/StickyFooter";
import { SoftKeyboardAvoidingView } from "@coco/shared/components/SoftKeyboardAvoidingView";
import { FieldError } from "@coco/shared/components/FieldError";
import { useFormErrors } from "@coco/shared/hooks/useFormErrors";
import { useEffect, useRef, useState } from "react";
import { FormScrollView } from "@coco/shared/components/FormScrollView";
import {
	View,
	StyleSheet,
} from "react-native";
import { useTheme } from "@coco/shared/hooks/useTheme";
import { FontSize, Spacing } from "@coco/shared/config/theme";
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
	SecondaryButton,
	ScreenHeader,
} from "@coco/shared/components";
import { Chip } from "@coco/shared/components/Chip";
import { FormSection, FormSubsection } from "@coco/shared/components/FormHeadings";
import { OptionRow } from "@coco/shared/components/OptionRow";
import { useIsTablet } from "@coco/shared/hooks/useIsTablet";
import { formatClock } from "@coco/shared/utils/calendar";
import { SettingList, SettingSheet } from "@/components/SettingList";
import { TimeSelect } from "@coco/shared/components/TimeSelect";
import { SegmentedChoice } from "@coco/shared/components/SegmentedChoice";
import { isAllDay } from "@coco/shared/core/entities/Business";

type DayMode = "hours" | "all" | "closed";
const DAY_MODES: { value: DayMode; label: string }[] = [
	{ value: "hours", label: "Con horario" },
	{ value: "all", label: "24 horas" },
	{ value: "closed", label: "Cerrado" },
];

const DAY_NAMES = ["Domingo", "Lunes", "Martes", "Miércoles", "Jueves", "Viernes", "Sábado"];
/** La semana se muestra de lunes a domingo. */
const WEEK = [1, 2, 3, 4, 5, 6, 0];
const modeOf = (h: OpeningDay): DayMode => (h.isClosed ? "closed" : isAllDay(h) ? "all" : "hours");
const summary = (h: OpeningDay) =>
	h.isClosed ? "Cerrado" : isAllDay(h) ? "24 horas" : `${formatClock(h.open)} – ${formatClock(h.close)}`;
const isDayValid = (h: OpeningDay) =>
	h.isClosed || (isValidTime(h.open) && isValidTime(h.close) && (h.open !== h.close || isAllDay(h)));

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

	const isTablet = useIsTablet();
	// En tablet siempre hay un día a la vista (hoy); en teléfono se ve la lista y se entra al que se toque.
	const [picked, setPicked] = useState<number | null>(null);
	const selected = picked ?? (isTablet ? new Date().getDay() : null);
	// Días que reciben lo mismo que el elegido, y cómo estaban al abrirlo (para poder desmarcarlos).
	const [copies, setCopies] = useState<number[]>([]);
	const opened = useRef<OpeningDay[]>(hours);
	const [editingZone, setEditingZone] = useState(false);

	const openDay = (day: number) => {
		opened.current = hours;
		setCopies([]);
		setPicked(day);
	};

	const changeDay = (change: (h: OpeningDay) => OpeningDay) =>
		setHours((prev) => {
			const source = prev.find((h) => h.day === selected);
			if (!source) return prev;
			const next = change(source);
			return prev.map((h) => (h.day === selected || copies.includes(h.day) ? { ...next, day: h.day } : h));
		});

	const setMode = (mode: DayMode) =>
		changeDay((h) => {
			if (mode === "closed") return { ...h, isClosed: true };
			if (mode === "all") return { ...h, isClosed: false, open: "00:00", close: "00:00" };
			// Al salir de 24 horas vuelve un horario normal.
			return { ...h, isClosed: false, ...(isAllDay(h) && { open: "09:00", close: "22:00" }) };
		});

	const setCopyDays = (next: number[]) => {
		setCopies(next);
		setHours((prev) => {
			const source = prev.find((h) => h.day === selected)!;
			return prev.map((h) => {
				if (next.includes(h.day)) return { ...source, day: h.day };
				return copies.includes(h.day) ? opened.current.find((o) => o.day === h.day)! : h;
			});
		});
	};

	const isValid = hours.every(isDayValid);

	// En teléfono, «atrás» desde un día vuelve a la semana.
	const inDay = !isTablet && picked !== null;
	useEffect(() => {
		navigation.setOptions?.({ gestureEnabled: !inDay });
		return navigation.addListener("beforeRemove", (e: any) => {
			if (!inDay || !["GO_BACK", "POP"].includes(e.data.action.type)) return;
			e.preventDefault();
			setPicked(null);
		});
	}, [navigation, inDay]);

	const { errorOf, validate } = validation.check({ hours: !isValid && "Revisa las horas de los días abiertos" });

	const handleSave = async () => {
		if (!validate()) {
			const wrong = hours.find((h) => !isDayValid(h));
			if (wrong) openDay(wrong.day);
			return;
		}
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

	const zone = TIMEZONE_OPTIONS.find((o) => o.value === timezone)?.label ?? timezone;
	const day = hours.find((h) => h.day === selected);

	const week = (
		<>
			<SettingList
				items={[
					{ key: "auto", label: "Abrir y cerrar solo", hint: autoSchedule ? "Según este horario; a mano se respeta hasta el siguiente cambio" : "Tú abres y cierras desde el inicio", toggle: { value: autoSchedule, onChange: setAutoSchedule } },
					{ key: "zone", label: "Zona horaria", value: zone.split(" (")[0], set: true, onPress: isOwner ? () => setEditingZone(true) : undefined },
				]}
			/>
			<SettingList
				title="Tu semana"
				items={WEEK.map((n) => hours.find((h) => h.day === n))
					.filter((h): h is OpeningDay => !!h)
					.map((h) => ({
						key: String(h.day),
						label: DAY_NAMES[h.day],
						value: summary(h),
						set: !h.isClosed,
						active: isTablet && h.day === selected,
						onPress: () => openDay(h.day),
					}))}
			/>
			<FieldError flush message={errorOf("hours")} />
		</>
	);

	const dayEditor = day && (
		<View style={styles.dayEditor}>
			<SegmentedChoice<DayMode> value={modeOf(day)} options={DAY_MODES} onChange={setMode} />
			{modeOf(day) === "hours" && (
				<View style={styles.times}>
					<View style={styles.time}>
						<TimeSelect label="Abre" title="Abre a las" value={day.open} onChange={(open) => changeDay((h) => ({ ...h, open }))} />
					</View>
					<View style={styles.time}>
						<TimeSelect label="Cierra" title="Cierra a las" value={day.close} onChange={(close) => changeDay((h) => ({ ...h, close }))} />
					</View>
				</View>
			)}
			{!isDayValid(day) && <FieldError flush message="La hora de abrir y la de cerrar no pueden ser iguales" />}
			<FormSubsection title="Usar este horario también en" style={styles.copyTitle} />
			<View style={styles.chips}>
				{WEEK.filter((n) => n !== day.day).map((n) => (
					<Chip
						key={n}
						label={DAY_NAMES[n].slice(0, 3)}
						active={copies.includes(n)}
						onPress={() => setCopyDays(copies.includes(n) ? copies.filter((x) => x !== n) : [...copies, n])}
					/>
				))}
			</View>
			<SecondaryButton title="Elegir toda la semana" onPress={() => setCopyDays(WEEK.filter((n) => n !== day.day))} />
		</View>
	);

	return (
		<SoftKeyboardAvoidingView style={{ flex: 1, backgroundColor: colors.backgroundLight }}>
			<ScreenHeader
				title={inDay ? DAY_NAMES[picked] : "Horarios de Atención"}
				onBack={() => (inDay ? setPicked(null) : navigation.goBack())}
				fontSizeTitle={FontSize.xl}
			/>

			<FormScrollView
				key={inDay ? "day" : "week"}
				style={{ flex: 1 }}
				contentContainerStyle={styles.scrollContent}
				keyboardShouldPersistTaps="handled"
				showsVerticalScrollIndicator={false}
			>
				{isTablet ? (
					<View style={styles.panes}>
						<View style={styles.pane}>{week}</View>
						<View style={styles.pane}>
							{day && <FormSection title={DAY_NAMES[day.day]} />}
							{dayEditor}
						</View>
					</View>
				) : inDay ? (
					dayEditor
				) : (
					week
				)}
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
					title={inDay ? "Listo" : "Guardar Cambios"}
					onPress={inDay ? () => setPicked(null) : handleSave}
					loading={loading}
					marginBottom={Math.max(insets.bottom, 12)}
				/>
			</StickyFooter>
			<SettingSheet visible={editingZone} title="Zona horaria" hint="También se usa para los horarios de tus repartidores." onClose={() => setEditingZone(false)}>
				<View style={styles.zones}>
					{TIMEZONE_OPTIONS.map((o) => (
						<OptionRow key={o.value} type="radio" label={o.label} selected={o.value === timezone} onPress={() => setTimezone(o.value)} />
					))}
				</View>
			</SettingSheet>
		</SoftKeyboardAvoidingView>
	);
};

const styles = StyleSheet.create({
	scrollContent: {
		paddingHorizontal: 16,
		paddingBottom: 20,
	},
	panes: { flexDirection: "row", gap: Spacing.lg, alignItems: "flex-start" },
	pane: { flex: 1, gap: Spacing.sm },
	dayEditor: { gap: Spacing.sm, paddingTop: Spacing.sm },
	times: { flexDirection: "row", alignItems: "flex-end", gap: Spacing.sm },
	time: { flex: 1 },
	copyTitle: { marginTop: Spacing.md },
	chips: { flexDirection: "row", flexWrap: "wrap", gap: Spacing.sm },
	zones: { gap: Spacing.sm, paddingBottom: Spacing.sm },
	bottomContainer: {
		padding: 16,
		borderTopWidth: 1,
	},
});
