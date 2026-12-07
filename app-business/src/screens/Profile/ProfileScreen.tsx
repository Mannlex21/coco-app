import {
	View,
	StyleSheet,
	ScrollView,
	Platform,
} from "react-native";
import { Text } from "@coco/shared/components/Typography";
import { useTheme } from "@coco/shared/hooks/useTheme";
import { FontSize, Spacing, FontWeight } from "@coco/shared/config/theme";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import Constants from "expo-constants";
import {
	BusinessSelectorCard,
	TeamCard,
	LogoutCard,
} from "@/screens/Profile/components";
import { ProfileHeader } from "@coco/shared/components/profile/ProfileHeader";
import { PreferencesCard } from "@coco/shared/components/profile/PreferencesCard";
import { AboutCard } from "@coco/shared/components/profile/AboutCard";
import { useAppStore } from "@coco/shared/hooks/useAppStore";
import { BUSINESS_STATUS_BADGE } from "@/utils/businessStatus";

export const ProfileScreen = () => {
	const { colors } = useTheme();
	const insets = useSafeAreaInsets();
	const activeBusiness = useAppStore((state) => state.activeBusiness);

	const headerBgColor = colors.surfaceLight;
	const backgroundBg = colors.backgroundLight;
	const subTextColor = colors.textSecondaryLight;

	return (
		<View style={[styles.container, { backgroundColor: headerBgColor }]}>
			<ProfileHeader
				badge={
					activeBusiness
						? BUSINESS_STATUS_BADGE[activeBusiness.status]
						: null
				}
			/>

			<View style={[styles.body, { backgroundColor: backgroundBg }]}>
				<ScrollView
					contentContainerStyle={[
						styles.scrollContent,
						{
							paddingBottom:
								Platform.OS === "ios" ? insets.bottom + 20 : 30,
						},
					]}
					showsVerticalScrollIndicator={false}
				>
					<BusinessSelectorCard />
					<TeamCard />
					<PreferencesCard />
					<AboutCard />
					<LogoutCard />

					<Text style={[styles.versionText, { color: subTextColor }]}>
						Coco App - Socio v
						{Constants.expoConfig?.version ?? "1.0.0"} (Beta)
					</Text>
				</ScrollView>
			</View>
		</View>
	);
};

const styles = StyleSheet.create({
	container: {
		flex: 1,
	},
	body: {
		flex: 1,
	},
	scrollContent: {
		padding: Spacing.md,
		gap: Spacing.md,
	},
	versionText: {
		textAlign: "center",
		fontSize: FontSize.xs,
		fontWeight: FontWeight.medium,
		paddingTop: Spacing.md,
		paddingBottom: Spacing.xs,
	},
});
