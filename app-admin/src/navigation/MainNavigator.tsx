import type { WebRoutes } from "@coco/shared/navigation/webLinking";
import { webCardStyle } from "@coco/shared/navigation/webCardStyle";
import React, { useEffect, useState } from "react";
import { createBottomTabNavigator } from "@react-navigation/bottom-tabs";
import { createStackNavigator } from "@react-navigation/stack";
import { FloatingTabBar } from "@coco/shared/components/FloatingTabBar";
import { useTheme } from "@coco/shared/hooks/useTheme";
import { UserSetupScreen } from "@coco/shared/screens/UserSetupScreen";
import { ChangePasswordScreen } from "@coco/shared/screens/ChangePasswordScreen";
import { InboxScreen } from "@coco/shared/screens/InboxScreen";
import { useInboxSync } from "@coco/shared/hooks/useInbox";
import { openFromPush, usePushNotifications } from "@coco/shared/hooks/usePushNotifications";
import { useNavigation } from "@react-navigation/native";
import { getDashboard } from "@/api/admin";
import { TopNavLayout, usePendingStore } from "@/components/TopNav";
import { ProfileShell, useSectionOptions } from "@coco/shared/components/profile/ProfileShell";
import { PAGE, PageColumn } from "@coco/shared/components/WideLayout";
import { useIsWide } from "@coco/shared/hooks/useIsTablet";
import { DashboardScreen } from "@/screens/Dashboard/DashboardScreen";
import { PendingScreen } from "@/screens/Pending/PendingScreen";
import { BusinessesScreen } from "@/screens/Businesses/BusinessesScreen";
import { BusinessDetailScreen } from "@/screens/Businesses/BusinessDetailScreen";
import { BusinessCatalogScreen } from "@/screens/Businesses/BusinessCatalogScreen";
import { BusinessStampCardScreen } from "@/screens/Businesses/BusinessStampCardScreen";
import { UsersScreen } from "@/screens/Users/UsersScreen";
import { UserDetailScreen } from "@/screens/Users/UserDetailScreen";
import { MoreScreen } from "@/screens/More/MoreScreen";
import { OrdersScreen } from "@/screens/More/OrdersScreen";
import { CardPaymentsScreen } from "@/screens/More/CardPaymentsScreen";
import { DriverEarningsScreen } from "@/screens/More/DriverEarningsScreen";
import { RevenueScreen } from "@/screens/More/RevenueScreen";
import { SettingsScreen } from "@/screens/More/SettingsScreen";
import { MunicipalityFeesScreen } from "@/screens/More/MunicipalityFeesScreen";
import { ZoneWarningsScreen } from "@/screens/More/ZoneWarningsScreen";
import { CatalogsScreen } from "@/screens/More/CatalogsScreen";
import { AuditScreen } from "@/screens/More/AuditScreen";
import { PushScreen } from "@/screens/More/PushScreen";
import { BillingScreen } from "@/screens/More/BillingScreen";
import { PromotionsScreen } from "@/screens/More/PromotionsScreen";
import { AdReviewScreen } from "@/screens/More/AdReviewScreen";
import { NoticesScreen } from "@/screens/More/NoticesScreen";
import { ProspectsScreen } from "@/screens/Prospects/ProspectsScreen";
import { ProspectFormScreen } from "@/screens/Prospects/ProspectFormScreen";

// Web: la dirección de cada pantalla (ver shared/navigation/webLinking). Una pantalla nueva se agrega aquí.
export const WEB_ROUTES: WebRoutes = {
	tabs: {
		Resumen: "",
		Negocios: "negocios",
		Pendientes: "pendientes",
		Usuarios: "usuarios",
		"Más": "mas",
	},
	screens: {
		BusinessDetail: "negocios/:id",
		BusinessCatalog: "negocios/:id/catalogo",
		BusinessStampCard: "negocios/:id/sellos",
		UserDetail: "usuarios/:id",
		Orders: "pedidos",
		Revenue: "ingresos",
		DriverEarnings: "ganancias-repartidores",
		CardPayments: "pagos-tarjeta",
		Settings: "ajustes",
		MunicipalityFees: "cuotas-municipio",
		ZoneWarnings: "aviso-zonas",
		Catalogs: "catalogos",
		Audit: "auditoria",
		Push: "avisos",
		Billing: "cobros",
		Promotions: "promociones",
		AdReview: "anuncios",
		Notices: "comunicados",
		Prospects: "prospectos",
		ProspectForm: "prospectos/lugar",
		ChangePassword: "cuenta/contrasena",
		UserSetup: "cuenta/editar",
		Inbox: "notificaciones",
	},
};

// En tablet y computadora las secciones de «Más» llevan su menú al lado, sin tocar las pantallas.
const more = ({ children }: { children: React.ReactNode }) => <ProfileShell menu={<MoreScreen />}>{children}</ProfileShell>;

const MoreTab = () => {
	const wide = useIsWide();
	return <ProfileShell menu={<MoreScreen />}>{wide ? <UserSetupScreen embedded /> : <MoreScreen />}</ProfileShell>;
};

const RootStack = createStackNavigator();
const Tab = createBottomTabNavigator();

const TAB_ICONS: Record<string, [any, any]> = {
	Resumen: ["pulse-outline", "pulse"],
	Negocios: ["storefront-outline", "storefront"],
	Usuarios: ["people-outline", "people"],
	Más: ["menu-outline", "menu"],
};

/** Lo que espera revisión: negocios por aprobar y reportes de citas. */
const usePendingCount = () => {
	const count = usePendingStore((s) => s.count);
	useEffect(() => {
		let alive = true;
		const load = () =>
			getDashboard()
				.then((d) => alive && usePendingStore.setState({ count: d.businesses_pending + d.reports_open + d.client_reports_open + d.content_reports_open + d.review_reports_open }))
				.catch(() => {});
		load();
		const id = setInterval(load, 60_000);
		return () => {
			alive = false;
			clearInterval(id);
		};
	}, []);
	return count;
};

const TabNavigator = () => {
	const { colors } = useTheme();
	useInboxSync();
	const pending = usePendingCount();
	const wide = useIsWide();

	return (
		<Tab.Navigator
			// En pantalla ancha las pestañas van arriba (TopNav).
			tabBar={(props) => wide ? null : (
				<FloatingTabBar
					{...props}
					accent={colors.adminBg}
					roundRoute="Pendientes"
					roundIcon="checkmark-done-outline"
					roundIconActive="checkmark-done"
					roundBadge={pending > 0 ? pending : undefined}
					icons={TAB_ICONS}
				/>
			)}
			screenOptions={{ headerShown: false }}
		>
			<Tab.Screen name="Resumen" component={DashboardScreen} />
			<Tab.Screen name="Negocios" component={BusinessesScreen} />
			<Tab.Screen name="Pendientes" component={PendingScreen} />
			<Tab.Screen name="Usuarios" component={UsersScreen} />
			<Tab.Screen name="Más" component={MoreTab} />
		</Tab.Navigator>
	);
};

export const MainNavigator = () => {
	const section = useSectionOptions();
	const { colors } = useTheme();
	const navigation = useNavigation<any>();
	// Registra el token de este dispositivo y abre la pantalla de cada aviso.
	usePushNotifications((data) => {
		const pending = { name: "Tabs", params: { screen: "Pendientes" } };
		openFromPush(navigation, data, {
			admin_notice: "Inbox",
			admin_approval: pending,
			admin_ad: "AdReview",
			admin_access: pending,
			admin_receipt: "Billing",
			admin_report: "Billing",
			admin_zone_fee: "MunicipalityFees",
			admin_content: { name: "Tabs", params: { screen: "Pendientes", params: { section: "content", nonce: Date.now() } } },
			admin_review: { name: "Tabs", params: { screen: "Pendientes", params: { section: "reviews", nonce: Date.now() } } },
		});
	});
	return (
		<RootStack.Navigator
			layout={(props) => <TopNavLayout {...props} />}
			screenOptions={{
				headerShown: false,
				cardStyle: [{ backgroundColor: colors.backgroundLight }, webCardStyle],
			}}
		>
			<RootStack.Screen name="Tabs" component={TabNavigator} />
			<RootStack.Screen name="BusinessDetail" component={BusinessDetailScreen} />
			<RootStack.Screen name="BusinessCatalog" component={BusinessCatalogScreen} />
			<RootStack.Screen name="BusinessStampCard" component={BusinessStampCardScreen} />
			<RootStack.Screen name="UserDetail" component={UserDetailScreen} />
			<RootStack.Group screenOptions={section()}>
				<RootStack.Screen name="Orders" layout={more} component={OrdersScreen} />
				<RootStack.Screen name="Revenue" layout={more} component={RevenueScreen} />
				<RootStack.Screen name="DriverEarnings" layout={more} component={DriverEarningsScreen} />
				<RootStack.Screen name="CardPayments" layout={more} component={CardPaymentsScreen} />
				<RootStack.Screen name="Settings" layout={more} component={SettingsScreen} />
				<RootStack.Screen name="MunicipalityFees" layout={more} component={MunicipalityFeesScreen} />
				<RootStack.Screen name="ZoneWarnings" layout={more} component={ZoneWarningsScreen} />
				<RootStack.Screen name="Catalogs" layout={more} component={CatalogsScreen} />
				<RootStack.Screen name="Audit" layout={more} component={AuditScreen} />
				<RootStack.Screen name="Push" layout={more} component={PushScreen} />
				<RootStack.Screen name="Billing" layout={more} component={BillingScreen} />
				<RootStack.Screen name="Promotions" layout={more} component={PromotionsScreen} />
				<RootStack.Screen name="AdReview" layout={more} component={AdReviewScreen} />
				<RootStack.Screen name="Notices" layout={more} component={NoticesScreen} />
				<RootStack.Screen name="ChangePassword" layout={more} component={ChangePasswordScreen} />
				<RootStack.Screen name="UserSetup" layout={more} component={UserSetupScreen} />
			</RootStack.Group>
			<RootStack.Screen name="Prospects" component={ProspectsScreen} />
			<RootStack.Screen name="ProspectForm" component={ProspectFormScreen} />
			<RootStack.Screen name="Inbox" component={InboxScreen} layout={({ children }) => <PageColumn max={PAGE.narrow}>{children}</PageColumn>} />
		</RootStack.Navigator>
	);
};
