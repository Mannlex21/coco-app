import { View, StyleSheet } from "react-native";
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
import { MenuCard, MenuRow, MenuSectionTitle } from "@coco/shared/components/MenuKit";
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
			label: "Zonas donde trabajas",
			route: "Coverage",
			badge: 0,
		},
		{
			icon: "cash-outline" as const,
			label: "Mi cuenta con Coco",
			route: "Billing",
			badge: 0,
		},
		{
			icon: "musical-notes-outline" as const,
			label: "Tono de avisos",
			route: "Tone",
			badge: 0,
		},
	];

	return (
		<View style={styles.wrap}>
			<MenuSectionTitle>Negocios</MenuSectionTitle>
			<MenuCard>
				{rows.map((row, i) => (
					<MenuRow
						key={row.route}
						title={row.label}
						leading={<Ionicons name={row.icon} size={22} color={colors.textSecondaryLight} />}
						onPress={() => navigation.navigate(row.route)}
						last={i === rows.length - 1}
						right={
							<View style={styles.rightBox}>
								{row.badge > 0 && (
									<View style={[styles.badge, { backgroundColor: colors.warning }]}>
										<Text style={[styles.badgeText, { color: colors.textOnPrimary }]}>{row.badge}</Text>
									</View>
								)}
								<Ionicons name="chevron-forward" size={18} color={colors.textSecondaryLight} />
							</View>
						}
					/>
				))}
			</MenuCard>
		</View>
	);
};

const styles = StyleSheet.create({
	wrap: { gap: Spacing.sm },
	rightBox: { flexDirection: "row", alignItems: "center", gap: Spacing.sm },
	badge: {
		minWidth: 20,
		height: 20,
		borderRadius: BorderRadius.full,
		alignItems: "center",
		justifyContent: "center",
		paddingHorizontal: 5,
	},
	badgeText: { fontSize: FontSize.xs, fontWeight: FontWeight.bold },
});
