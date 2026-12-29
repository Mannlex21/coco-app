import { View, StyleSheet, TouchableOpacity } from "react-native";
import { Text } from "@coco/shared/components/Typography";
import { Ionicons } from "@expo/vector-icons";
import { useTheme } from "@coco/shared/hooks/useTheme";
import { useAppStore } from "@coco/shared/hooks/useAppStore";
import { BorderRadius, FontSize, FontWeight, Spacing } from "@coco/shared/config/theme";

const OPTIONS = [
	{ mode: "owner", icon: "storefront-outline", title: "Dueño", hint: "Mis negocios" },
	{ mode: "staff", icon: "people-outline", title: "Colaborador", hint: "Donde trabajo" },
] as const;

/** Elige con qué cuenta se trabaja: dueño (negocios propios) o empleado (negocios donde me agregaron). */
export const AccessModeSelector = () => {
	const { colors } = useTheme();
	const mode = useAppStore((s) => s.accessMode);
	const setMode = useAppStore((s) => s.setAccessMode);

	return (
		<View style={[styles.track, { backgroundColor: colors.inputBg, borderColor: colors.borderLight }]}>
			{OPTIONS.map((o) => {
				const active = mode === o.mode;
				return (
					<TouchableOpacity
						key={o.mode}
						activeOpacity={0.8}
						onPress={() => setMode(o.mode)}
						style={[styles.segment, active && { backgroundColor: colors.businessBg }]}
						accessibilityRole="button"
						accessibilityState={{ selected: active }}
						accessibilityLabel={`Entrar como ${o.title}`}
					>
						<Ionicons name={o.icon} size={22} color={active ? colors.textOnPrimary : colors.textSecondaryLight} />
						<View>
							<Text style={[styles.title, { color: active ? colors.textOnPrimary : colors.textPrimaryLight }]}>{o.title}</Text>
							<Text style={[styles.hint, { color: active ? colors.textOnPrimary : colors.textSecondaryLight }]}>{o.hint}</Text>
						</View>
					</TouchableOpacity>
				);
			})}
		</View>
	);
};

const styles = StyleSheet.create({
	track: {
		flexDirection: "row",
		borderRadius: BorderRadius.lg,
		borderWidth: 1,
		padding: 4,
		gap: 4,
	},
	segment: {
		flex: 1,
		flexDirection: "row",
		alignItems: "center",
		justifyContent: "center",
		gap: Spacing.sm,
		paddingVertical: Spacing.sm + 2,
		borderRadius: BorderRadius.md,
	},
	title: { fontSize: FontSize.md, fontWeight: FontWeight.bold },
	hint: { fontSize: FontSize.xs },
});
