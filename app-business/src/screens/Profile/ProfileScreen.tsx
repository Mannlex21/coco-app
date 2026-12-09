import {
	View,
	StyleSheet,
	ScrollView,
} from "react-native";
import { Text } from "@coco/shared/components/Typography";
import { useTheme } from "@coco/shared/hooks/useTheme";
import { FontSize, Spacing, FontWeight } from "@coco/shared/config/theme";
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
import { AccessModeSelector } from "@/components/AccessModeSelector";
import { useStaffAccessStore } from "@coco/shared/hooks/useStaffAccess";

export const ProfileScreen = () => {
	const { colors } = useTheme();
	const activeBusiness = useAppStore((state) => state.activeBusiness);
	const accessMode = useAppStore((state) => state.accessMode);
	// El selector aparece cuando la cuenta también trabaja en algún negocio.
	const worksElsewhere = useStaffAccessStore((s) => s.memberships.some((m) => m.status === "active"));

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
							paddingBottom: 110,
						},
					]}
					showsVerticalScrollIndicator={false}
				>
					{(worksElsewhere || accessMode === "staff") && <AccessModeSelector />}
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
