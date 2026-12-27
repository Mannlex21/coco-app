import { useCallback } from "react";
import { useFocusEffect } from "@react-navigation/native";
import { VersionText } from "@coco/shared/components/profile/VersionText";
import {
	View,
	StyleSheet,
	ScrollView,
} from "react-native";
import { useMenuScroll } from "@coco/shared/components/profile/ProfileShell";
import { useTabBarClearance } from "@coco/shared/hooks/useTabBarClearance";
import { Text } from "@coco/shared/components/Typography";
import { useTheme } from "@coco/shared/hooks/useTheme";
import { FontSize, FontWeight, Spacing } from "@coco/shared/config/theme";
import { ProfileHeader } from "@coco/shared/components/profile/ProfileHeader";
import { PreferencesCard } from "@coco/shared/components/profile/PreferencesCard";
import { AboutCard } from "@coco/shared/components/profile/AboutCard";
import { TeamCard } from "@/screens/Profile/components/TeamCard";
import { LogoutCard } from "@/screens/Profile/components/LogoutCard";
import { useDriverApproval } from "@/hooks/useDriverApproval";
import { DRIVER_APPROVAL_BADGE } from "@/utils/driverApproval";

export const ProfileScreen = () => {
	const { colors } = useTheme();
	const tabClearance = useTabBarClearance();
	const menuScroll = useMenuScroll();
	const { approval, reload } = useDriverApproval();
	// Si el administrador resuelve la solicitud mientras la app está abierta, la insignia se actualiza al volver aquí.
	useFocusEffect(
		useCallback(() => {
			reload();
		}, [reload]),
	);

	return (
		<View style={[styles.container, { backgroundColor: colors.backgroundLight }]}>
			<ProfileHeader badge={approval ? DRIVER_APPROVAL_BADGE[approval] : null} />

			<View style={[styles.body, { backgroundColor: colors.backgroundLight }]}>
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
					<TeamCard />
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
