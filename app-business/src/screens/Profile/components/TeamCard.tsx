import { View, StyleSheet, TouchableOpacity } from "react-native";
import { Text } from "@coco/shared/components/Typography";
import { Ionicons } from "@expo/vector-icons";
import { useNavigation } from "@react-navigation/native";
import { useTheme } from "@coco/shared/hooks/useTheme";
import { FontSize, FontWeight, Spacing } from "@coco/shared/config/theme";
import { useAppStore } from "@coco/shared/hooks/useAppStore";
import { useIsOwner, usePermission } from "@coco/shared/hooks/useStaffAccess";

export const TeamCard = () => {
	const { colors } = useTheme();
	const navigation = useNavigation<any>();
	const hasService = useAppStore(
		(s) => s.activeBusiness?.fulfillmentModes.includes("service") ?? false,
	);
	const isStaffMode = useAppStore((s) => s.accessMode === "staff");
	const isOwner = useIsOwner();
	const canManageDrivers = usePermission("drivers_manage");
	const canAssign = usePermission("orders_assign");

	const row = (icon: any, label: string, screen: string) => (
		<TouchableOpacity
			key={screen}
			style={styles.optionRow}
			onPress={() => navigation.navigate(screen)}
			activeOpacity={0.6}
		>
			<View style={styles.optionLeft}>
				<Ionicons name={icon} size={22} color={colors.textSecondaryLight} />
				<Text style={[styles.optionLabel, { color: colors.textPrimaryLight }]}>{label}</Text>
			</View>
			<Ionicons name="chevron-forward" size={20} color={colors.textSecondaryLight} />
		</TouchableOpacity>
	);

	return (
		<View style={styles.sectionContainer}>
			<Text style={[styles.sectionTitle, { color: colors.textSecondaryLight }]}>Equipo</Text>

			{(canManageDrivers || canAssign) && row("bicycle", "Mis repartidores", "Drivers")}
			{isOwner && row("people-outline", "Trabajadores", "Staff")}
			{isOwner && hasService && row("card-outline", "Apartado y datos bancarios", "PaymentSettings")}
			{isStaffMode && row("briefcase-outline", "Trabajar en un negocio", "MyStaff")}
		</View>
	);
};

const styles = StyleSheet.create({
	sectionContainer: {
		width: "100%",
		paddingVertical: Spacing.sm,
	},
	sectionTitle: {
		fontSize: FontSize.sm,
		fontWeight: FontWeight.bold,
		marginBottom: Spacing.sm,
		paddingLeft: Spacing.xs,
	},
	optionRow: {
		flexDirection: "row",
		justifyContent: "space-between",
		alignItems: "center",
		paddingVertical: Spacing.md,
		paddingHorizontal: Spacing.xs,
	},
	optionLeft: {
		flexDirection: "row",
		alignItems: "center",
	},
	optionLabel: {
		fontSize: FontSize.md,
		fontWeight: FontWeight.medium,
		marginLeft: Spacing.md,
	},
});
