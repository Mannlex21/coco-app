import { useState } from "react";
import { StyleSheet, View } from "react-native";
import { InTabs, ScreenHeader } from "@coco/shared/components/ScreenHeader";
import { SectionTabs } from "@coco/shared/storefront/StorefrontStickyBar";
import { FontSize, Spacing } from "@coco/shared/config/theme";
import { useAppStore } from "@coco/shared/hooks/useAppStore";
import { useIsTablet } from "@coco/shared/hooks/useIsTablet";
import { usePermissionIn } from "@coco/shared/hooks/useStaffAccess";
import { useTheme } from "@coco/shared/hooks/useTheme";
import type { Business } from "@coco/shared/core/entities";
import { BusinessCoverageScreen } from "@/screens/Profile/screens/BusinessCoverageScreen";
import { BusinessScheduleScreen } from "@/screens/Profile/screens/BusinessScheduleScreen";
import { BusinessSetupScreen } from "@/screens/Profile/screens/BusinessSetupScreen";

const SCREENS = {
	BusinessSetup: BusinessSetupScreen,
	BusinessCoverage: BusinessCoverageScreen,
	BusinessSchedule: BusinessScheduleScreen,
};
type Section = keyof typeof SCREENS;

/** Las partes del negocio que esta persona puede editar, en orden de pestañas. */
export const businessSections = (business: Business, userId: string | undefined, can: ReturnType<typeof usePermissionIn>) => {
	const owner = business.ownerId === userId;
	const all: [Section, string, boolean][] = [
		["BusinessSetup", "Información", owner],
		["BusinessCoverage", "Zonas", owner],
		["BusinessSchedule", "Horarios", can(business, "hours_edit")],
	];
	return all.filter(([, , allowed]) => allowed).map(([route, title]) => ({ route, title }));
};

/** En tablet y web las tres partes del negocio son pestañas; en teléfono cada una sigue siendo su pantalla. */
const BusinessSections = ({ initial, ...props }: { initial: Section; route: any; navigation: any }) => {
	const business: Business | undefined = props.route.params?.business;
	const tablet = useIsTablet();
	const { colors } = useTheme();
	const userId = useAppStore((s) => s.user?.id);
	const can = usePermissionIn();
	const [current, setCurrent] = useState(initial);
	// Una pestaña visitada se queda montada: lo escrito sin guardar no se pierde al cambiar.
	const [visited, setVisited] = useState<Section[]>([initial]);
	const tabs = business ? businessSections(business, userId, can) : [];

	const Only = SCREENS[initial];
	if (!tablet || tabs.length < 2 || !tabs.some((t) => t.route === initial)) return <Only {...props} />;

	return (
		<View style={[styles.flex, { backgroundColor: colors.backgroundLight }]}>
			<ScreenHeader
				title={business!.name}
				step={props.route.params?.sub}
				onBack={() => props.navigation.goBack()}
				fontSizeTitle={FontSize.xl}
			/>
			<View style={[styles.tabs, { borderBottomColor: colors.borderLight }]}>
				<SectionTabs
					titles={tabs.map((t) => t.title)}
					activeIndex={tabs.findIndex((t) => t.route === current)}
					onSelect={(i) => {
						const next = tabs[i].route;
						setCurrent(next);
						setVisited((v) => (v.includes(next) ? v : [...v, next]));
					}}
				/>
			</View>
			<InTabs.Provider value>
				{visited.map((section) => {
					const Screen = SCREENS[section];
					return (
						<View key={section} style={section === current ? styles.flex : styles.hidden}>
							<Screen {...props} />
						</View>
					);
				})}
			</InTabs.Provider>
		</View>
	);
};

type Props = { route: any; navigation: any };
export const BusinessSetupSection = (props: Props) => <BusinessSections {...props} initial="BusinessSetup" />;
export const BusinessCoverageSection = (props: Props) => <BusinessSections {...props} initial="BusinessCoverage" />;
export const BusinessScheduleSection = (props: Props) => <BusinessSections {...props} initial="BusinessSchedule" />;

const styles = StyleSheet.create({
	flex: { flex: 1 },
	hidden: { display: "none" },
	tabs: { paddingHorizontal: Spacing.md, borderBottomWidth: StyleSheet.hairlineWidth },
});
