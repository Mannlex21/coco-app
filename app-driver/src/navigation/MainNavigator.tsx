import React, { ComponentProps, useEffect, useState } from "react";
import * as Notifications from "expo-notifications";
import { Platform } from "react-native";
import { createBottomTabNavigator } from "@react-navigation/bottom-tabs";
import {
	createStackNavigator,
	StackNavigationOptions,
} from "@react-navigation/stack";
import { useNavigation } from "@react-navigation/native";
import { Ionicons } from "@expo/vector-icons";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { FontSize, FontWeight } from "@coco/shared/config/theme";
import { useTheme } from "@coco/shared/hooks/useTheme";
import {
	PUSH_SUPPORTED,
	openFromPush,
	usePushNotifications,
} from "@coco/shared/hooks/usePushNotifications";
import { UserSetupScreen } from "@coco/shared/screens/UserSetupScreen";
import { LegalScreen } from "@coco/shared/screens/LegalScreen";
import { NotificationsScreen } from "@coco/shared/screens/NotificationsScreen";
import { DeleteAccountScreen } from "@coco/shared/screens/DeleteAccountScreen";
import { ChangePasswordScreen } from "@coco/shared/screens/ChangePasswordScreen";
import { useDriverSync } from "@/hooks/useDriverSync";
import { isOffer, isActive, useDriverStore } from "@/hooks/useDriverStore";
import { DashboardScreen } from "@/screens/Dashboard/DashboardScreen";
import { OrdersScreen } from "@/screens/Orders/OrdersScreen";
import { OrderDetailScreen } from "@/screens/Orders/OrderDetailScreen";
import { ProfileScreen } from "@/screens/Profile/ProfileScreen";
import { MyCodeScreen } from "@/screens/Profile/screens/MyCodeScreen";
import { BusinessesScreen } from "@/screens/Profile/screens/BusinessesScreen";
import { SettlementsScreen } from "@/screens/Profile/screens/SettlementsScreen";
import { useVehicles } from "@/hooks/useVehicles";
import { VehicleOnboardingScreen } from "@/screens/Start/VehicleOnboardingScreen";
import { VehiclesScreen } from "@/screens/Profile/screens/VehiclesScreen";
import { SuspendedScreen } from "@/screens/SuspendedScreen";
import { ConnectivityBanner } from "@/components/ConnectivityBanner";
import { useAppStore } from "@coco/shared/hooks/useAppStore";

const RootStack = createStackNavigator();
const Tab = createBottomTabNavigator();

const TabNavigator = () => {
	const insets = useSafeAreaInsets();
	const { colors } = useTheme();
	const navigation = useNavigation<any>();
	useDriverSync();
	// Canal Android de las ofertas, con su propio sonido (el aviso lo manda send-push con channelId "offers").
	useEffect(() => {
		if (Platform.OS !== "android" || !PUSH_SUPPORTED) return;
		Notifications.setNotificationChannelAsync("offers", {
			name: "Ofertas de pedidos",
			importance: Notifications.AndroidImportance.MAX,
			sound: "offer.wav",
			vibrationPattern: [0, 400, 200, 400, 200, 400],
		}).catch((err) => console.error("Error creando canal de ofertas:", err));
	}, []);
	// Los avisos de pedido traen orderId; el resto abre su pantalla según el tipo.
	usePushNotifications((data) =>
		openFromPush(navigation, data, {
			driver_invitation: "Businesses",
			link_updated: "Businesses",
			settlement_reviewed: "Settlements",
		}),
	);

	const offersCount = useDriverStore(
		(state) => state.orders.filter(isOffer).length,
	);
	const activeCount = useDriverStore(
		(state) => state.orders.filter(isActive).length,
	);
	const invitations = useDriverStore(
		(state) => state.links.filter((l) => l.status === "pending").length,
	);

	return (
		<>
		<ConnectivityBanner />
		<Tab.Navigator
			screenOptions={({ route }) => ({
				headerShown: false,
				tabBarActiveTintColor: colors.driverBg,
				tabBarInactiveTintColor: colors.textSecondaryLight,
				tabBarStyle: {
					height: Platform.OS === "ios" ? 70 + insets.bottom : 90,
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
				tabBarBadgeStyle: { backgroundColor: colors.warning },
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
					return <Ionicons name={iconName} size={22} color={color} />;
				},
			})}
		>
			<Tab.Screen name="Inicio" component={DashboardScreen} />
			<Tab.Screen
				name="Pedidos"
				component={OrdersScreen}
				options={{
					tabBarBadge:
						offersCount + activeCount > 0
							? offersCount + activeCount
							: undefined,
				}}
			/>
			<Tab.Screen
				name="Perfil"
				component={ProfileScreen}
				options={{
					tabBarBadge: invitations > 0 ? invitations : undefined,
				}}
			/>
		</Tab.Navigator>
		</>
	);
};

export const MainNavigator = () => {
	const { colors } = useTheme();
	const suspended = useAppStore((state) => state.user?.status === "suspended");
	if (suspended) return <SuspendedScreen />;

	const getScreenOptions = (
		defaultTitle: string,
		presentation: "card" | "modal" = "card",
	) => {
		return ({ route }: any): StackNavigationOptions => ({
			headerShown: false,
			title: route.params?.title || defaultTitle,
			presentation,
			...(presentation === "modal" && { animation: "slide_from_bottom" }),
		});
	};

	// Primer paso del repartidor: con qué vehículo trabaja (se puede omitir).
	const { vehicles, loaded: vehiclesLoaded, save: saveVehicle } = useVehicles();
	const [skippedVehicle, setSkippedVehicle] = useState(false);
	if (vehiclesLoaded && vehicles.length === 0 && !skippedVehicle) {
		return <VehicleOnboardingScreen save={saveVehicle} onSkip={() => setSkippedVehicle(true)} />;
	}

	return (
		<RootStack.Navigator
			screenOptions={{
				headerShown: false,
				cardStyle: { backgroundColor: colors.surfaceLight },
			}}
		>
			<RootStack.Screen name="Tabs" component={TabNavigator} />
			<RootStack.Screen
				name="OrderDetail"
				component={OrderDetailScreen}
				options={getScreenOptions("Pedido")}
			/>
			<RootStack.Screen
				name="MyCode"
				component={MyCodeScreen}
				options={getScreenOptions("Mi código")}
			/>
			<RootStack.Screen
				name="Businesses"
				component={BusinessesScreen}
				options={getScreenOptions("Mis negocios")}
			/>
			<RootStack.Screen
				name="Vehicles"
				component={VehiclesScreen}
				options={getScreenOptions("Mis vehículos")}
			/>
			<RootStack.Screen
				name="Settlements"
				component={SettlementsScreen}
				options={getScreenOptions("Corte semanal")}
			/>
			<RootStack.Screen
				name="UserSetup"
				component={UserSetupScreen}
				options={getScreenOptions("Editar Perfil", "modal")}
			/>
			<RootStack.Screen
				name="Legal"
				component={LegalScreen}
				options={getScreenOptions("Legal")}
			/>
			<RootStack.Screen
				name="Notifications"
				component={NotificationsScreen}
				options={getScreenOptions("Notificaciones")}
			/>
			<RootStack.Screen
				name="DeleteAccount"
				component={DeleteAccountScreen}
				options={getScreenOptions("Eliminar cuenta")}
			/>
			<RootStack.Screen
				name="ChangePassword"
				component={ChangePasswordScreen}
				options={getScreenOptions("Cambiar contraseña")}
			/>
		</RootStack.Navigator>
	);
};
