import React, { ComponentProps } from "react";
import { Platform } from "react-native";
import { createBottomTabNavigator } from "@react-navigation/bottom-tabs";
import {
	createStackNavigator,
	StackNavigationOptions,
} from "@react-navigation/stack";
import { Ionicons } from "@expo/vector-icons";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { FontSize, FontWeight } from "@coco/shared/config/theme";
import { useTheme } from "@coco/shared/hooks/useTheme";
import { openFromPush, usePushNotifications } from "@coco/shared/hooks/usePushNotifications";
import { useNavigation } from "@react-navigation/native";
import { UserSetupScreen } from "@coco/shared/screens/UserSetupScreen";
import { LegalScreen } from "@coco/shared/screens/LegalScreen";
import { NotificationsScreen } from "@coco/shared/screens/NotificationsScreen";
import { DeleteAccountScreen } from "@coco/shared/screens/DeleteAccountScreen";
import { ChangePasswordScreen } from "@coco/shared/screens/ChangePasswordScreen";
import { useOrderStore } from "@coco/shared/hooks/useOrderStore";
import { useClientSync } from "@/hooks/clientOrders";
import { useInboxSync } from "@/hooks/useInbox";
import { InboxScreen } from "@/screens/Inbox/InboxScreen";
import { useFavoritesSync } from "@/hooks/useFavorites";
import { useAddressesSync } from "@/hooks/useAddresses";
import { ErrandScreen } from "@/screens/Errand/ErrandScreen";
import { isActiveOrder } from "@/utils/orderUi";
import { HomeScreen } from "@/screens/Home/HomeScreen";
import { BusinessDetailScreen } from "@/screens/Business/BusinessDetailScreen";
import { BusinessInfoScreen } from "@/screens/Business/BusinessInfoScreen";
import { CartScreen } from "@/screens/Cart/CartScreen";
import { CheckoutScreen } from "@/screens/Cart/CheckoutScreen";
import { OrdersScreen } from "@/screens/Orders/OrdersScreen";
import { OrderDetailScreen } from "@/screens/Orders/OrderDetailScreen";
import { ProfileScreen } from "@/screens/Profile/ProfileScreen";

const RootStack = createStackNavigator();
const Tab = createBottomTabNavigator();

const TabNavigator = () => {
	const navigation = useNavigation<any>();
	useClientSync();
	useFavoritesSync();
	useInboxSync();
	useAddressesSync();
	// Registra el token y abre el pedido al tocar un aviso (todos los avisos del cliente traen orderId).
	usePushNotifications((data) => openFromPush(navigation, data, {}));
	const activeOrders = useOrderStore((s) => s.orders.filter(isActiveOrder).length);
	const insets = useSafeAreaInsets();
	const { colors } = useTheme();
	const tabBarHeight = Platform.OS === "ios" ? 70 + insets.bottom : 90;

	return (
		<Tab.Navigator
			screenOptions={({ route }) => ({
				headerShown: false,
				tabBarActiveTintColor: colors.clientBg,
				tabBarInactiveTintColor: colors.textSecondaryLight,
				tabBarStyle: {
					height: tabBarHeight,
					paddingBottom: Platform.OS === "ios" ? insets.bottom : 12,
					paddingTop: 10,
					backgroundColor: colors.surfaceLight,
					borderTopWidth: 1,
					borderTopColor: colors.borderLight,
					elevation: 10,
					shadowColor: "#000",
					shadowOffset: { width: 0, height: -3 },
					shadowOpacity: 0.05,
					shadowRadius: 5,
				},
				tabBarLabelStyle: {
					fontSize: FontSize.xs,
					fontWeight: FontWeight.semibold,
					marginTop: 2,
				},
				tabBarIcon: ({ focused, color }) => {
					let iconName: ComponentProps<typeof Ionicons>["name"];

					switch (route.name) {
						case "Inicio":
							iconName = focused ? "home" : "home-outline";
							break;
						case "Pedidos":
							iconName = focused ? "receipt" : "receipt-outline";
							break;
						case "Perfil":
							iconName = focused ? "person" : "person-outline";
							break;
						default:
							iconName = "help-outline";
					}

					return (
						<Ionicons
							name={iconName as any}
							size={22}
							color={color}
						/>
					);
				},
			})}
		>
			<Tab.Screen name="Inicio" component={HomeScreen} />
			<Tab.Screen
				name="Pedidos"
				component={OrdersScreen}
				options={{ tabBarBadge: activeOrders > 0 ? activeOrders : undefined, tabBarBadgeStyle: { backgroundColor: colors.warning } }}
			/>
			<Tab.Screen name="Perfil" component={ProfileScreen} />
		</Tab.Navigator>
	);
};

export const MainNavigator = () => {
	const { colors } = useTheme();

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
			screenOptions={{
				headerShown: false,
				cardStyle: { backgroundColor: colors.surfaceLight },
			}}
		>
			<RootStack.Screen name="Tabs" component={TabNavigator} />
			<RootStack.Screen name="BusinessDetail" component={BusinessDetailScreen} options={getScreenOptions("Negocio")} />
			<RootStack.Screen name="BusinessInfo" component={BusinessInfoScreen} options={getScreenOptions("Información de la tienda")} />
			<RootStack.Screen name="Errand" component={ErrandScreen} options={getScreenOptions("Mandado")} />
			<RootStack.Screen name="Cart" component={CartScreen} options={getScreenOptions("Carrito")} />
			<RootStack.Screen name="Checkout" component={CheckoutScreen} options={getScreenOptions("Confirmar pedido")} />
			<RootStack.Screen name="OrderDetail" component={OrderDetailScreen} options={getScreenOptions("Pedido")} />
			<RootStack.Screen name="UserSetup" component={UserSetupScreen} options={getScreenOptions("Editar Perfil", "modal")} />
			<RootStack.Screen name="Legal" component={LegalScreen} options={getScreenOptions("Legal")} />
			<RootStack.Screen name="Notifications" component={InboxScreen} options={getScreenOptions("Notificaciones")} />
			<RootStack.Screen name="NotificationPrefs" component={NotificationsScreen} options={getScreenOptions("Preferencias")} />
			<RootStack.Screen name="DeleteAccount" component={DeleteAccountScreen} options={getScreenOptions("Eliminar cuenta")} />
			<RootStack.Screen name="ChangePassword" component={ChangePasswordScreen} options={getScreenOptions("Cambiar contraseña")} />
		</RootStack.Navigator>
	);
};
