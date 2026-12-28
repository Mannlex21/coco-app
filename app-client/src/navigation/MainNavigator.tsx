import type { WebRoutes } from "@coco/shared/navigation/webLinking";
import { webCardStyle } from "@coco/shared/navigation/webCardStyle";
import React from "react";
import { createBottomTabNavigator } from "@react-navigation/bottom-tabs";
import {
	createStackNavigator,
	StackNavigationOptions,
} from "@react-navigation/stack";
import { FloatingTabBar } from "@coco/shared/components/FloatingTabBar";
import { useSectionOptions } from "@coco/shared/components/profile/ProfileShell";
import { useIsWide } from "@coco/shared/hooks/useIsTablet";
import { TopNavLayout } from "@/components/TopNav";
import { ConnectivityBanner } from "@coco/shared/components/ConnectivityBanner";
import { useTheme } from "@coco/shared/hooks/useTheme";
import { useAppStore } from "@coco/shared/hooks/useAppStore";
import { openFromPush, usePushNotifications } from "@coco/shared/hooks/usePushNotifications";
import { useNavigation } from "@react-navigation/native";
import { UserSetupScreen } from "@coco/shared/screens/UserSetupScreen";
import { LegalScreen } from "@coco/shared/screens/LegalScreen";
import { SuspendedScreen } from "@coco/shared/screens/SuspendedScreen";
import { NotificationsScreen } from "@coco/shared/screens/NotificationsScreen";
import { DeleteAccountScreen } from "@coco/shared/screens/DeleteAccountScreen";
import { CardsScreen } from "@coco/shared/screens/CardsScreen";
import { ChangePasswordScreen } from "@coco/shared/screens/ChangePasswordScreen";
import { useOrderStore } from "@coco/shared/hooks/useOrderStore";
import { useClientSync } from "@/hooks/clientOrders";
import { useInboxSync } from "@coco/shared/hooks/useInbox";
import { InboxScreen } from "@coco/shared/screens/InboxScreen";
import { useFavoritesSync } from "@/hooks/useFavorites";
import { useAddressGate } from "@coco/shared/hooks/useAddresses";
import { AddressGatePending, AddressRequiredScreen } from "@coco/shared/screens/AddressRequiredScreen";
import { ErrandScreen } from "@/screens/Errand/ErrandScreen";
import { isActiveOrder } from "@/utils/orderUi";
import { HomeScreen } from "@/screens/Home/HomeScreen";
import { ErrandsScreen } from "@/screens/Home/ErrandsScreen";
import { BusinessDetailScreen } from "@/screens/Business/BusinessDetailScreen";
import { ProductDetailScreen } from "@/screens/Business/ProductDetailScreen";
import { BusinessInfoScreen } from "@/screens/Business/BusinessInfoScreen";
import { CartScreen } from "@/screens/Cart/CartScreen";
import { CheckoutScreen } from "@/screens/Cart/CheckoutScreen";
import { OrdersScreen } from "@/screens/Orders/OrdersScreen";
import { OrderDetailScreen } from "@/screens/Orders/OrderDetailScreen";
import { TrackingScreen } from "@/screens/Orders/TrackingScreen";
import { ProfileScreen, ProfileShell } from "@/screens/Profile/ProfileScreen";
import { PAGE, PageColumn } from "@coco/shared/components/WideLayout";
import { AddressesScreen } from "@coco/shared/screens/AddressesScreen";
import { StampCardsScreen } from "@/screens/Profile/StampCardsScreen";
import { AddressFormScreen } from "@coco/shared/screens/AddressFormScreen";

// Web: la dirección de cada pantalla (ver shared/navigation/webLinking). Una pantalla nueva se agrega aquí.
export const WEB_ROUTES: WebRoutes = {
	tabs: {
		Inicio: "",
		Mandados: "mandados",
		Pedidos: "pedidos",
		Perfil: "perfil",
	},
	screens: {
		BusinessDetail: "business/:businessId",
		ProductDetail: "product/:businessId/:productId",
		BusinessInfo: "business/:businessId/info",
		Errand: "mandado",
		Cart: "carrito",
		Checkout: "confirmar",
		OrderDetail: "pedidos/:orderId",
		Tracking: "seguir/:orderId",
		UserSetup: "cuenta/editar",
		Legal: "legal",
		Inbox: "notificaciones",
		NotificationPrefs: "cuenta/notificaciones",
		DeleteAccount: "cuenta/eliminar",
		ChangePassword: "cuenta/contrasena",
		Cards: "cuenta/tarjetas",
		Addresses: "cuenta/direcciones",
		StampCards: "cuenta/sellos",
		AddressForm: "cuenta/direccion",
	},
	optional: { ProductDetail: ["business"] },
};

// Acomodo en pantallas grandes sin tocar la pantalla: columna centrada, o junto al menú del Perfil.
const narrow = ({ children }: { children: React.ReactNode }) => <PageColumn>{children}</PageColumn>;
const profile = ({ children }: { children: React.ReactNode }) => <ProfileShell>{children}</ProfileShell>;
// La dirección también se abre desde Inicio y al pagar.
const address = ({ children }: { children: React.ReactNode }) => <ProfileShell onlyFromMenu>{children}</ProfileShell>;

const RootStack = createStackNavigator();
const Tab = createBottomTabNavigator();

const TAB_ICONS: Record<string, [any, any]> = {
	Inicio: ["home-outline", "home"],
	Mandados: ["bicycle-outline", "bicycle"],
	Perfil: ["person-outline", "person"],
};

const TabNavigator = () => {
	const navigation = useNavigation<any>();
	useClientSync();
	useFavoritesSync();
	useInboxSync();
	// Registra el token y abre el pedido al tocar un aviso (todos los avisos del cliente traen orderId).
	usePushNotifications((data) => openFromPush(navigation, data, {}));
	const activeOrders = useOrderStore((s) => s.orders.filter(isActiveOrder).length);
	const { colors } = useTheme();
	const wide = useIsWide();

	return (
		<>
		<ConnectivityBanner message="Sin conexión: lo que ves puede no estar actualizado." />
		<Tab.Navigator
			// En pantalla ancha las pestañas van arriba (TopNav).
			tabBar={(props) => wide ? null : (
				<FloatingTabBar
					{...props}
					accent={colors.clientBg}
					roundRoute="Pedidos"
					roundIcon="receipt-outline"
					roundIconActive="receipt"
					roundBadge={activeOrders > 0 ? activeOrders : undefined}
					icons={TAB_ICONS}
				/>
			)}
			screenOptions={{ headerShown: false }}
		>
			<Tab.Screen name="Inicio" component={HomeScreen} />
			<Tab.Screen name="Mandados" component={ErrandsScreen} />
			<Tab.Screen name="Pedidos" component={OrdersScreen} />
			<Tab.Screen name="Perfil" component={ProfileScreen} />
		</Tab.Navigator>
		</>
	);
};

export const MainNavigator = () => {
	const section = useSectionOptions();
	const { colors } = useTheme();
	const suspended = useAppStore((state) => state.user?.status === "suspended");
	// Sin dirección con estado y municipio no ve negocios ni pide (la base también lo impide).
	const { missing: missingAddress, pending: addressPending } = useAddressGate();
	if (suspended) return <SuspendedScreen />;
	if (addressPending) return <AddressGatePending />;
	if (missingAddress) return <PageColumn max={PAGE.split}><AddressRequiredScreen /></PageColumn>;

	const getScreenOptions = (
		defaultTitle: string,
		presentation: "card" | "modal" = "card",
	): ((props: { route: any }) => StackNavigationOptions) =>
		({ route }) => ({
			headerShown: false,
			title: route.params?.title || defaultTitle,
			presentation,
			...(presentation === "modal" && { animation: "slide_from_bottom" }),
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
			<RootStack.Screen name="BusinessDetail" component={BusinessDetailScreen} options={getScreenOptions("Negocio")} />
			<RootStack.Screen name="ProductDetail" component={ProductDetailScreen} options={getScreenOptions("Producto")} />
			<RootStack.Screen name="BusinessInfo" layout={narrow} component={BusinessInfoScreen} options={getScreenOptions("Información de la tienda")} />
			<RootStack.Screen name="Errand" component={ErrandScreen} options={getScreenOptions("Mandado")} />
			<RootStack.Screen name="Cart" component={CartScreen} options={getScreenOptions("Carrito")} />
			<RootStack.Screen name="Checkout" component={CheckoutScreen} options={getScreenOptions("Confirmar pedido")} />
			<RootStack.Screen name="OrderDetail" component={OrderDetailScreen} options={getScreenOptions("Pedido")} />
			<RootStack.Screen name="Tracking" component={TrackingScreen} options={getScreenOptions("Seguir mi pedido")} />
			<RootStack.Screen name="UserSetup" layout={profile} component={UserSetupScreen} options={section(getScreenOptions("Editar Perfil", "modal"))} />
			<RootStack.Screen name="Cards" layout={profile} component={CardsScreen} options={section(getScreenOptions("Mis tarjetas"))} />
			<RootStack.Screen name="StampCards" layout={profile} component={StampCardsScreen} options={section(getScreenOptions("Mis sellos"))} />
			<RootStack.Screen name="Addresses" layout={profile} component={AddressesScreen} options={section(getScreenOptions("Direcciones"))} />
			<RootStack.Screen name="AddressForm" layout={address} component={AddressFormScreen} options={section(getScreenOptions("Dirección"))} />
			<RootStack.Screen name="Legal" layout={profile} component={LegalScreen} options={section(getScreenOptions("Legal"))} />
			<RootStack.Screen name="Inbox" layout={profile} component={InboxScreen} options={section(getScreenOptions("Notificaciones"))} />
			<RootStack.Screen name="NotificationPrefs" layout={profile} component={NotificationsScreen} options={section(getScreenOptions("Preferencias"))} />
			<RootStack.Screen name="DeleteAccount" layout={profile} component={DeleteAccountScreen} options={section(getScreenOptions("Eliminar cuenta"))} />
			<RootStack.Screen name="ChangePassword" layout={profile} component={ChangePasswordScreen} options={section(getScreenOptions("Cambiar contraseña"))} />
		</RootStack.Navigator>
	);
};
