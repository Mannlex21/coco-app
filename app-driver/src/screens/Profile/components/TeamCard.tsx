import {
	View,
	StyleSheet,
	TouchableOpacity,
} from "react-native";
import { Text } from "@coco/shared/components/Typography";
import { Ionicons } from "@expo/vector-icons";
import { useNavigation } from "@react-navigation/native";
import { useTheme } from "@coco/shared/hooks/useTheme";
import {
	BorderRadius,
	FontSize,
	FontWeight,
	Spacing,
} from "@coco/shared/config/theme";
import { useDriverStore } from "@/hooks/useDriverStore";

export const TeamCard = () => {
	const { colors } = useTheme();
	const navigation = useNavigation<any>();
	const invitations = useDriverStore(
		(state) => state.links.filter((l) => l.status === "pending").length,
	);

	const rows = [
		{
			icon: "key-outline" as const,
			label: "Mi código",
			route: "MyCode",
			badge: 0,
		},
		{
			icon: "storefront-outline" as const,
			label: "Mis negocios e invitaciones",
			route: "Businesses",
			badge: invitations,
		},
		{
			icon: "car-outline" as const,
			label: "Mis vehículos",
			route: "Vehicles",
			badge: 0,
		},
		{
			icon: "map-outline" as const,
			label: "Municipios donde trabajas",
			route: "Coverage",
			badge: 0,
		},
	];

	return (
		<View style={styles.sectionContainer}>
			<Text style={[styles.sectionTitle, { color: colors.textSecondaryLight }]}>
				Negocios
			</Text>

			{rows.map((row) => (
				<TouchableOpacity
					key={row.route}
					style={styles.optionRow}
					onPress={() => navigation.navigate(row.route)}
					activeOpacity={0.6}
				>
					<View style={styles.optionLeft}>
						<Ionicons
							name={row.icon}
							size={22}
							color={colors.textSecondaryLight}
						/>
						<Text
							style={[
								styles.optionLabel,
								{ color: colors.textPrimaryLight },
							]}
						>
							{row.label}
						</Text>
					</View>
					<View style={styles.optionLeft}>
						{row.badge > 0 && (
							<View
								style={[
									styles.badge,
									{ backgroundColor: colors.warning },
								]}
							>
								<Text style={[styles.badgeText, { color: colors.textOnPrimary }]}>
									{row.badge}
								</Text>
							</View>
						)}
						<Ionicons
							name="chevron-forward"
							size={20}
							color={colors.textSecondaryLight}
						/>
					</View>
				</TouchableOpacity>
			))}
		</View>
	);
};

const styles = StyleSheet.create({
	sectionContainer: { width: "100%", paddingVertical: Spacing.sm },
	sectionTitle: {
		fontSize: FontSize.sm,
		fontWeight: FontWeight.bold,
		textTransform: "uppercase",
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
	optionLeft: { flexDirection: "row", alignItems: "center", gap: Spacing.sm },
	optionLabel: {
		fontSize: FontSize.md,
		fontWeight: FontWeight.medium,
		marginLeft: Spacing.xs,
	},
	badge: {
		minWidth: 20,
		height: 20,
		borderRadius: BorderRadius.full,
		alignItems: "center",
		justifyContent: "center",
		paddingHorizontal: 5,
	},
	badgeText: {
		fontSize: FontSize.xs,
		fontWeight: FontWeight.bold,
	},
});
