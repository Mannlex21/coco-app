import { useCallback, useState } from "react";
import { Pressable, StyleSheet, View } from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { useFocusEffect } from "@react-navigation/native";
import { InputField, PrimaryButton, ScreenHeader } from "@coco/shared/components";
import { NumberStepper } from "@coco/shared/components/NumberStepper";
import { FormSection } from "@coco/shared/components/FormHeadings";
import { FormScrollView } from "@coco/shared/components/FormScrollView";
import { StickyFooter } from "@coco/shared/components/StickyFooter";
import { SoftKeyboardAvoidingView } from "@coco/shared/components/SoftKeyboardAvoidingView";
import { Text } from "@coco/shared/components/Typography";
import { BorderRadius, FontSize, FontWeight, Spacing } from "@coco/shared/config/theme";
import { useAppStore } from "@coco/shared/hooks/useAppStore";
import { useFormErrors } from "@coco/shared/hooks/useFormErrors";
import { useTheme } from "@coco/shared/hooks/useTheme";
import { useDialog, useSupabaseContext, useToast } from "@coco/shared/providers";
import { friendlyMessage } from "@coco/shared/utils/friendlyError";
import { SecondaryButton } from "@coco/shared/components/SecondaryButton";
import { CodeScanner } from "@/screens/Access/CodeScanner";
import { codeFromQr, LINK_URL } from "@/screens/Kitchen/kitchen";
import { useOpenKitchen } from "@/screens/Kitchen/useOpenKitchen";
import { useTableCount } from "@/screens/Tables/store";

/** El mismo tope que kitchen_screen_link en la base. */
const MAX_SCREENS = 3;

interface Screen {
	id: string;
	name: string;
	last_seen_at: string | null;
}

const seen = (at: string | null) => {
	if (!at) return "Todavía no se conecta";
	if (Date.now() - Date.parse(at) < 120_000) return "Conectada ahora";
	return `Última vez: ${new Date(at).toLocaleString("es-MX", { day: "numeric", month: "short", hour: "numeric", minute: "2-digit" })}`;
};

/** Ajustes del salón del negocio activo: mesas, carteles, pantallas de cocina y sus tiempos. Solo el dueño. */
export const KitchenScreensScreen = ({ navigation }: any) => {
	const { colors } = useTheme();
	const supabase = useSupabaseContext();
	const business = useAppStore((s) => s.activeBusiness);
	const { showDialog } = useDialog();
	const { showToast } = useToast();
	const form = useFormErrors();
	const [code, setCode] = useState("");
	const [name, setName] = useState("");
	const [screens, setScreens] = useState<Screen[] | null>(null);
	const [saving, setSaving] = useState(false);
	const [codeError, setCodeError] = useState<string | null>(null);
	const [minutes, setMinutes] = useState<{ warn: number; late: number } | null>(null);
	const [tables, setTables] = useState<number | null>(null);
	const openKitchen = useOpenKitchen(navigation);
	const businessId = business?.id;

	const load = useCallback(async () => {
		if (!businessId) return;
		const { data, error } = await supabase
			.from("kitchen_screens")
			.select("id, name, last_seen_at")
			.eq("business_id", businessId)
			.order("linked_at");
		if (error) return console.error("Error cargando pantallas de cocina:", error);
		setScreens(data ?? []);
		const times = await supabase.from("kitchen_settings").select("warn_min, late_min, table_count").eq("business_id", businessId).maybeSingle();
		if (times.error) return console.error("Error cargando los tiempos de cocina:", times.error);
		// Sin fila valen los de la base (kitchen_feed).
		setMinutes({ warn: times.data?.warn_min ?? 10, late: times.data?.late_min ?? 20 });
		setTables(times.data?.table_count ?? 0);
	}, [supabase, businessId]);

	useFocusEffect(useCallback(() => void load(), [load]));

	if (!business) return null;

	const full = (screens?.length ?? 0) >= MAX_SCREENS;
	const suggested = screens?.length ? `Cocina ${screens.length + 1}` : "Cocina";

	const link = async (value: string) => {
		setSaving(true);
		const { data, error } = await supabase.rpc("kitchen_screen_link", { p_code: value, p_business: business.id, p_name: name.trim() || suggested });
		setSaving(false);
		if (error) return form.notice.show("error", friendlyMessage(error.message, "No se pudo vincular. Inténtalo de nuevo."));
		if (!data) return setCodeError("Código incorrecto o vencido: usa el que muestra la pantalla");
		showToast("Pantalla vinculada");
		setCode("");
		setName("");
		load();
	};

	// Se guarda al tocar, como un ajuste; las pantallas lo toman en su siguiente consulta.
	const saveMinutes = async (next: { warn: number; late: number }) => {
		const previous = minutes;
		setMinutes(next);
		const { error } = await supabase.from("kitchen_settings").upsert({ business_id: business.id, warn_min: next.warn, late_min: next.late });
		if (!error) return;
		setMinutes(previous);
		form.notice.show("error", "No se pudo guardar. Inténtalo de nuevo.");
	};

	const saveTables = async (next: number) => {
		const previous = tables;
		setTables(next);
		const { error } = await supabase.from("kitchen_settings").upsert({ business_id: business.id, table_count: next });
		if (!error) return useTableCount.getState().set(business.id, next);
		setTables(previous);
		form.notice.show("error", "No se pudo guardar. Inténtalo de nuevo.");
	};

	// Quien vincula una pantalla le deja ver sus pedidos: se confirma antes, también al escanear.
	const confirm = (value: string) => {
		const clean = value.replace(/[^A-Za-z0-9]/g, "").toUpperCase();
		if (clean.length !== 6) return setCodeError("El código tiene 6 letras o números");
		setCodeError(null);
		showDialog({
			type: "options",
			title: "Vincular pantalla",
			message: `La pantalla con el código ${clean} verá los pedidos en preparación de ${business.name}. Vincúlala solo si es tuya.`,
			confirmText: "Vincular",
			cancelText: "Cancelar",
			onConfirm: () => link(clean),
		});
	};

	const unlink = (screen: Screen) =>
		showDialog({
			type: "options",
			intent: "error",
			title: "Desvincular pantalla",
			message: `«${screen.name}» dejará de ver tus pedidos.`,
			confirmText: "Desvincular",
			cancelText: "Cancelar",
			onConfirm: async () => {
				const { error } = await supabase.from("kitchen_screens").delete().eq("id", screen.id);
				if (error) return form.notice.show("error", "No se pudo desvincular. Inténtalo de nuevo.");
				load();
			},
		});

	return (
		<SoftKeyboardAvoidingView style={[styles.flex, { backgroundColor: colors.backgroundLight }]}>
			<ScreenHeader step title="Mesas y comanda" subtitle={business.name} onBack={() => navigation.goBack()} fontSizeTitle={FontSize.xl} />
			<FormScrollView ref={form.scrollRef as any} contentContainerStyle={styles.content}>
				{tables !== null && (
					<FormSection title="Mesas" subtitle="Se numeran solas, de la 1 en adelante. Con 0 no se muestra la pestaña Mesas.">
						<NumberStepper label="Número de mesas" value={tables} min={0} max={100} onChange={saveTables} style={styles.stepper} />
						{tables > 0 && <SecondaryButton title="Carteles con QR" onPress={() => navigation.navigate("TableSigns")} />}
					</FormSection>
				)}

				{screens && (
					<FormSection
						title={`Pantallas vinculadas (${screens.length} de ${MAX_SCREENS})`}
						subtitle={full ? "Para vincular otra, primero desvincula una." : undefined}
					>
						{screens.length === 0 && <Text style={{ color: colors.textSecondaryLight }}>Todavía no hay ninguna.</Text>}
						{screens.map((screen) => (
							<View key={screen.id} style={[styles.card, { borderColor: colors.borderLight, backgroundColor: colors.surfaceLight }]}>
								<Ionicons name="tv-outline" size={22} color={colors.textSecondaryLight} />
								<View style={styles.flex}>
									<Text style={{ color: colors.textPrimaryLight, fontWeight: FontWeight.semibold }}>{screen.name}</Text>
									<Text style={{ color: colors.textSecondaryLight, fontSize: FontSize.sm }}>{seen(screen.last_seen_at)}</Text>
								</View>
								<Pressable onPress={() => unlink(screen)} accessibilityRole="button" hitSlop={12}>
									<Text style={{ color: colors.error, fontWeight: FontWeight.semibold }}>Desvincular</Text>
								</Pressable>
							</View>
						))}
					</FormSection>
				)}

				{screens && (
					<FormSection title="Cocina en este aparato" subtitle="Abre la comanda aquí mismo; cuenta como una de tus pantallas.">
						<SecondaryButton title="Abrir cocina" onPress={openKitchen} />
					</FormSection>
				)}

				{minutes && (
					<FormSection title="Tiempos de espera" subtitle="Minutos que lleva una comanda para cambiar de color en la cocina.">
						<NumberStepper
							label="Ámbar a los (minutos)"
							value={minutes.warn}
							min={1}
							max={minutes.late - 1}
							onChange={(warn) => saveMinutes({ ...minutes, warn })}
							style={styles.stepper}
						/>
						<NumberStepper
							label="Rojo a los (minutos)"
							value={minutes.late}
							min={minutes.warn + 1}
							max={240}
							onChange={(late) => saveMinutes({ ...minutes, late })}
							style={styles.stepper}
						/>
					</FormSection>
				)}

				{screens && !full && (
					<FormSection title="Vincular una pantalla" subtitle="En la tablet, tele o computadora de tu cocina abre esta dirección:">
						<Text selectable style={[styles.url, { color: colors.textPrimaryLight }]}>
							{LINK_URL}
						</Text>
						<CodeScanner
							hint="Apunta al QR de la pantalla"
							parse={codeFromQr}
							onCode={(value) => {
								setCode(value);
								confirm(value);
							}}
						/>
						<InputField
							label="Código de la pantalla"
							showLabel
							placeholder="K7M 4QX"
							value={code}
							maxLength={7}
							autoCapitalize="characters"
							autoCorrect={false}
							error={codeError}
							editable={!saving}
							onChangeText={(value) => {
								setCode(value.toUpperCase());
								setCodeError(null);
							}}
						/>
						<InputField label="Nombre" showLabel placeholder={suggested} value={name} maxLength={40} editable={!saving} onChangeText={setName} />
					</FormSection>
				)}
			</FormScrollView>
			<StickyFooter notice={form.notice} bar>
				{!full && <PrimaryButton title="Vincular" loading={saving} onPress={() => confirm(code)} />}
			</StickyFooter>
		</SoftKeyboardAvoidingView>
	);
};

const styles = StyleSheet.create({
	flex: { flex: 1 },
	content: { padding: Spacing.md, gap: Spacing.lg, paddingBottom: 20 },
	stepper: { marginTop: 0 },
	url: { fontSize: FontSize.md, fontWeight: FontWeight.bold },
	card: { flexDirection: "row", alignItems: "center", gap: Spacing.md, borderWidth: 1, borderRadius: BorderRadius.lg, padding: Spacing.md },
});
