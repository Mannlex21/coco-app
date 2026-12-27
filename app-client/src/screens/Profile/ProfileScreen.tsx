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
import { LogoutCard } from "@/screens/Profile/components/LogoutCard";
import { PAGE, PageColumn } from "@coco/shared/components/WideLayout";
import { useIsTablet, useIsWide } from "@coco/shared/hooks/useIsTablet";
import { UserSetupScreen } from "@coco/shared/screens/UserSetupScreen";

/** Perfil: en pantalla ancha el menú se queda a la izquierda de cada sección. */
export const ProfileShell = ({ children }: { children: React.ReactNode }) => {
	const tablet = useIsTablet();
	const wide = useIsWide();
	const { colors } = useTheme();
	if (!tablet) return <>{children}</>;
	return (
		<PageColumn max={wide ? PAGE.split : PAGE.narrow}>
			<View style={[styles.container, wide && styles.row]}>
				{wide && (
					<View style={[styles.menu, { borderColor: colors.borderLight }]}>
						<ProfileMenu />
					</View>
				)}
				<View style={styles.container}>{children}</View>
			</View>
		</PageColumn>
	);
};

export const ProfileScreen = () => {
	const wide = useIsWide();
	return <ProfileShell>{wide ? <UserSetupScreen embedded /> : <ProfileMenu />}</ProfileShell>;
};

const ProfileMenu = () => {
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
					<PreferencesCard addressesRoute="Addresses" cardsRoute="Cards" />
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
	row: { flexDirection: "row" },
	menu: { width: 380, borderRightWidth: StyleSheet.hairlineWidth },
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
