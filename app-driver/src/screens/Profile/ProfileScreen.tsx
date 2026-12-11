import {
	View,
	StyleSheet,
	ScrollView,
} from "react-native";
import { Text } from "@coco/shared/components/Typography";
import Constants from "expo-constants";
import { useTheme } from "@coco/shared/hooks/useTheme";
import { FontSize, FontWeight, Spacing } from "@coco/shared/config/theme";
import { ProfileHeader } from "@coco/shared/components/profile/ProfileHeader";
import { PreferencesCard } from "@coco/shared/components/profile/PreferencesCard";
import { AboutCard } from "@coco/shared/components/profile/AboutCard";
import { TeamCard } from "@/screens/Profile/components/TeamCard";
import { LogoutCard } from "@/screens/Profile/components/LogoutCard";

export const ProfileScreen = () => {
	const { colors } = useTheme();

	return (
		<View style={[styles.container, { backgroundColor: colors.surfaceLight }]}>
			<ProfileHeader />

			<View style={[styles.body, { backgroundColor: colors.backgroundLight }]}>
				<ScrollView
					contentContainerStyle={[
						styles.scrollContent,
						{
							paddingBottom: 110,
						},
					]}
					showsVerticalScrollIndicator={false}
				>
					<TeamCard />
					<PreferencesCard addressesRoute="Addresses" />
					<AboutCard />
					<LogoutCard />

					<Text
						style={[
							styles.versionText,
							{ color: colors.textSecondaryLight },
						]}
					>
						Coco Repartidor v{Constants.expoConfig?.version ?? "1.0.0"}{" "}
						(Beta)
					</Text>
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
