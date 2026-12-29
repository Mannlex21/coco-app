import { VersionText } from "@coco/shared/components/profile/VersionText";
import {
	View,
	StyleSheet,
	ScrollView,
	RefreshControl,
} from "react-native";
import { useProfileRefresh } from "@coco/shared/hooks/useProfileRefresh";
import { useTabBarClearance } from "@coco/shared/hooks/useTabBarClearance";
import { Text } from "@coco/shared/components/Typography";
import { useTheme } from "@coco/shared/hooks/useTheme";
import { FontSize, FontWeight, Spacing } from "@coco/shared/config/theme";
import { ProfileHeader } from "@coco/shared/components/profile/ProfileHeader";
import { PreferencesCard } from "@coco/shared/components/profile/PreferencesCard";
import { AboutCard } from "@coco/shared/components/profile/AboutCard";
import { LogoutCard } from "@/screens/Profile/components/LogoutCard";
import { ProfileShell as Shell, useMenuScroll } from "@coco/shared/components/profile/ProfileShell";
import { useIsWide } from "@coco/shared/hooks/useIsTablet";
import { UserSetupScreen } from "@coco/shared/screens/UserSetupScreen";

/** Las secciones de Perfil comparten el menú lateral. */
export const ProfileShell = ({ children, onlyFromMenu }: { children: React.ReactNode; onlyFromMenu?: boolean }) => (
	<Shell menu={<ProfileMenu />} onlyFromMenu={onlyFromMenu}>{children}</Shell>
);

export const ProfileScreen = () => {
	const wide = useIsWide();
	return <ProfileShell>{wide ? <UserSetupScreen embedded /> : <ProfileMenu />}</ProfileShell>;
};

const ProfileMenu = () => {
	const { colors } = useTheme();
	const tabClearance = useTabBarClearance();
	const menuScroll = useMenuScroll();
	const { refreshing, onRefresh } = useProfileRefresh();

	return (
		<View style={[styles.container, { backgroundColor: colors.backgroundLight }]}>
			<ProfileHeader />

			<View style={[styles.body, { backgroundColor: colors.backgroundLight }]}>
				<ScrollView
					{...menuScroll}
					refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} colors={[colors.clientBg]} tintColor={colors.clientBg} />}
					contentContainerStyle={[
						styles.scrollContent,
						{
							paddingBottom: tabClearance,
						},
					]}
					showsVerticalScrollIndicator={false}
				>
					<PreferencesCard addressesRoute="Addresses" cardsRoute="Cards" stampsRoute="StampCards" />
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
