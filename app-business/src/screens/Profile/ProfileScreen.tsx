import { VersionText } from "@coco/shared/components/profile/VersionText";
import {
	View,
	StyleSheet,
	ScrollView,
} from "react-native";
import { useTabBarClearance } from "@coco/shared/hooks/useTabBarClearance";
import { Text } from "@coco/shared/components/Typography";
import { useTheme } from "@coco/shared/hooks/useTheme";
import { FontSize, Spacing, FontWeight } from "@coco/shared/config/theme";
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
import { ProfileShell as Shell, useMenuScroll } from "@coco/shared/components/profile/ProfileShell";
import { useIsWide } from "@coco/shared/hooks/useIsTablet";
import { UserSetupScreen } from "@coco/shared/screens/UserSetupScreen";

/** Las secciones de Perfil comparten el menú lateral. */
export const ProfileShell = ({ children }: { children: React.ReactNode }) => <Shell menu={<ProfileMenu />}>{children}</Shell>;

export const ProfileScreen = () => {
	const wide = useIsWide();
	return <ProfileShell>{wide ? <UserSetupScreen embedded /> : <ProfileMenu />}</ProfileShell>;
};

const ProfileMenu = () => {
	const { colors } = useTheme();
	const tabClearance = useTabBarClearance();
	const menuScroll = useMenuScroll();
	const activeBusiness = useAppStore((state) => state.activeBusiness);
	const isStaffMode = useAppStore((state) => state.accessMode === "staff");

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
					{...menuScroll}
					contentContainerStyle={[
						styles.scrollContent,
						{
							paddingBottom: tabClearance,
						},
					]}
					showsVerticalScrollIndicator={false}
				>
					<BusinessSelectorCard />
					<TeamCard />
					<PreferencesCard
						addressesRoute={isStaffMode ? undefined : "Addresses"}
						cardsRoute={isStaffMode ? undefined : "Cards"}
					/>
					<AboutCard />
					<LogoutCard />

					<VersionText />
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
