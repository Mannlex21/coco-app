import { useEffect, useState } from "react";
import { View, StyleSheet } from "react-native";
import { Text } from "@coco/shared/components/Typography";
import { Ionicons } from "@expo/vector-icons";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useTheme } from "@coco/shared/hooks/useTheme";
import { useAppStore } from "@coco/shared/hooks/useAppStore";
import { useStaffGate } from "@coco/shared/hooks/useStaffAccess";
import { useSupabaseContext } from "@coco/shared/providers";
import { formatSchedule } from "@coco/shared/utils/weeklySchedule";
import { BorderRadius, FontSize, FontWeight, Spacing } from "@coco/shared/config/theme";
import { PrimaryButton, SecondaryButton } from "@coco/shared/components";

/** Empleado con vínculos activos pero ninguno en horario: no entra hasta que empiece su turno. */
export const OutOfShiftScreen = () => {
	const { colors } = useTheme();
	const insets = useSafeAreaInsets();
	const supabase = useSupabaseContext();
	const userId = useAppStore((s) => s.user?.id);
	const setAccessMode = useAppStore((s) => s.setAccessMode);
	const { activeLinks } = useStaffGate();
	const [ownsBusiness, setOwnsBusiness] = useState(false);

	// Con un negocio propio se puede seguir entrando como dueño.
	useEffect(() => {
		if (!userId) return;
		supabase
			.from("businesses")
			.select("id", { count: "exact", head: true })
			.eq("ownerId", userId)
			.then(({ count }) => setOwnsBusiness((count ?? 0) > 0));
	}, [supabase, userId]);

	return (
		<View style={[styles.container, { backgroundColor: colors.backgroundLight, paddingTop: insets.top + Spacing.xl, paddingBottom: insets.bottom + Spacing.lg }]}>
			<View style={[styles.icon, { backgroundColor: colors.businessLight }]}>
				<Ionicons name="time-outline" size={44} color={colors.businessBg} />
			</View>
			<Text style={[styles.title, { color: colors.textPrimaryLight }]}>Fuera de tu horario laboral</Text>
			<Text style={[styles.text, { color: colors.textSecondaryLight }]}>
				Tu cuenta de empleado solo entra dentro del horario que fijó cada negocio. Vuelve cuando empiece tu turno.
			</Text>

			<View style={styles.list}>
				{activeLinks.map((m) => (
					<View key={m.id} style={[styles.card, { backgroundColor: colors.surfaceLight, borderColor: colors.borderLight }]}>
						<Text style={{ color: colors.textPrimaryLight, fontWeight: FontWeight.semibold }}>{m.businessName}</Text>
						<Text style={{ color: colors.textSecondaryLight }}>{formatSchedule(m.schedule)}</Text>
					</View>
				))}
			</View>

			<View style={styles.actions}>
				{ownsBusiness && <PrimaryButton title="Entrar como dueño" onPress={() => setAccessMode("owner")} />}
				<SecondaryButton title="Cerrar sesión" onPress={() => supabase.auth.signOut()} />
			</View>
		</View>
	);
};

const styles = StyleSheet.create({
	container: { flex: 1, alignItems: "center", paddingHorizontal: Spacing.lg, gap: Spacing.md },
	icon: { width: 88, height: 88, borderRadius: 44, alignItems: "center", justifyContent: "center", marginTop: Spacing.xl },
	title: { fontSize: FontSize.xl, fontWeight: FontWeight.black, textAlign: "center" },
	text: { fontSize: FontSize.md, textAlign: "center" },
	list: { width: "100%", gap: Spacing.sm, marginTop: Spacing.md },
	card: { borderWidth: 1, borderRadius: BorderRadius.lg, padding: Spacing.md, gap: 2 },
	actions: { width: "100%", gap: Spacing.sm, marginTop: "auto" },
});
