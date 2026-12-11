import { VersionText } from "@coco/shared/components/profile/VersionText";
import {
	View,
	StyleSheet,
	ScrollView,
} from "react-native";
import { useTabBarClearance } from "@coco/shared/hooks/useTabBarClearance";
import { Text } from "@coco/shared/components/Typography";
import { useTheme } from "@coco/shared/hooks/useTheme";
import { FontSize, FontWeight, Spacing } from "@coco/shared/config/theme";
import { ProfileHeader } from "@coco/shared/components/profile/ProfileHeader";
import { PreferencesCard } from "@coco/shared/components/profile/PreferencesCard";
import { AboutCard } from "@coco/shared/components/profile/AboutCard";
import { TeamCard } from "@/screens/Profile/components/TeamCard";
import { LogoutCard } from "@/screens/Profile/components/LogoutCard";

export const ProfileScreen = () => {
	const { colors } = useTheme();
	const tabClearance = useTabBarClearance();

	return (
		<View style={[styles.container, { backgroundColor: colors.surfaceLight }]}>
			<ProfileHeader />

			<View style={[styles.body, { backgroundColor: colors.backgroundLight }]}>
				<ScrollView
					contentContainerStyle={[
						styles.scrollContent,
						{
							paddingBottom: tabClearance,
						},
					]}
					showsVerticalScrollIndicator={false}
				>
					<TeamCard />
					<PreferencesCard addressesRoute="Addresses" />
					<AboutCard />
					<LogoutCard />

					<VersionText />
				</ScrollView>
			</View>
		</View>
	);
};

const styles = StyleSheet.create({
	container: { flex: 1 },
	body: { flex: 1 },
	scrollContent: { padding: Spacing.md, gap: Spacing.md },
	versionText: {
		textAlign: "center",
		fontSize: FontSize.xs,
		fontWeight: FontWeight.medium,
		paddingTop: Spacing.md,
		paddingBottom: Spacing.xs,
	},
});
