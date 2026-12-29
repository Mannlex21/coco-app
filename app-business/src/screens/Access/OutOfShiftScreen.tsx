import { View, StyleSheet } from "react-native";
import { Text } from "@coco/shared/components/Typography";
import { Ionicons } from "@expo/vector-icons";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useTheme } from "@coco/shared/hooks/useTheme";
import { useStaffGate } from "@coco/shared/hooks/useStaffAccess";
import { useSupabaseContext } from "@coco/shared/providers";
import { formatSchedule } from "@coco/shared/utils/weeklySchedule";
import { BorderRadius, FontSize, FontWeight, Spacing } from "@coco/shared/config/theme";
import { PrimaryButton } from "@coco/shared/components";
import { signOutKeepingBiometric } from "@coco/shared/hooks/useBiometricLock";

/** Empleado con vínculos activos pero ninguno en horario: no entra hasta que empiece su turno. */
export const OutOfShiftScreen = () => {
	const { colors } = useTheme();
	const insets = useSafeAreaInsets();
	const supabase = useSupabaseContext();
	const { activeLinks } = useStaffGate();

	return (
		<View style={[styles.container, { backgroundColor: colors.backgroundLight, paddingTop: insets.top + Spacing.xl, paddingBottom: insets.bottom + Spacing.lg }]}>
			<View style={[styles.icon, { backgroundColor: colors.businessLight }]}>
				<Ionicons name="time-outline" size={44} color={colors.businessBg} />
			</View>
			<Text style={[styles.title, { color: colors.textPrimaryLight }]}>Fuera de tu horario laboral</Text>
			<Text style={[styles.text, { color: colors.textSecondaryLight }]}>
				Tu cuenta de colaborador solo entra dentro del horario que fijó cada negocio. Vuelve cuando empiece tu turno. Si tienes un negocio propio, cierra sesión y entra como Dueño.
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
				<PrimaryButton title="Cerrar sesión" onPress={() => signOutKeepingBiometric(supabase)} />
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
