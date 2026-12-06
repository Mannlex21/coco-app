import React, { ComponentProps } from "react";
import { Platform } from "react-native";
import { createBottomTabNavigator } from "@react-navigation/bottom-tabs";
import {
	createStackNavigator,
	StackNavigationOptions,
} from "@react-navigation/stack";
import { Ionicons } from "@expo/vector-icons";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { DashboardScreen } from "@/screens/Dashboard/DashboardScreen";
import { BusinessSetupScreen } from "@/screens/Profile/screens/BusinessSetupScreen";
import { FontSize, FontWeight } from "@coco/shared/config/theme";
import { CatalogScreen } from "@/screens/Catalog/CatalogScreen";
import { useTheme } from "@coco/shared/hooks/useTheme";
import { ProfileScreen } from "@/screens/Profile/ProfileScreen";
import { UserSetupScreen } from "@coco/shared/screens/UserSetupScreen";
import { SectionForm } from "@/screens/Catalog/Tabs/Sections/SectionForm";
import { ProductForm } from "@/screens/Catalog/Tabs/Products/ProductForm";
import { ProductPicker } from "@/screens/Catalog/Tabs/Products/ProductPicker";
import { ModifierForm } from "@/screens/Catalog/Tabs/ModifiersGroup/components/ModifierForm";
import { ModifierPicker } from "@/screens/Catalog/Tabs/ModifiersGroup/components/ModifierPicker";
import { ModifierGroupForm } from "@/screens/Catalog/Tabs/ModifiersGroup/ModifierGroupForm";
import { SectionPicker } from "@/screens/Catalog/Tabs/Sections/components/SectionPicker";
import { ModifierGroupPicker } from "@/screens/Catalog/Tabs/ModifiersGroup/components/ModifierGroupPicker";
import { CrossSellAssociation } from "@/screens/Catalog/Tabs/CrossSells/CrossSellAssociation";
import { CrossSellItemsConfig } from "@/screens/Catalog/Tabs/CrossSells/CrossSellItemsConfig";
import { DriversScreen } from "@/screens/Profile/screens/DriversScreen";
import { LegalScreen } from "@coco/shared/screens/LegalScreen";
import { NotificationsScreen } from "@coco/shared/screens/NotificationsScreen";
import { DeleteAccountScreen } from "@coco/shared/screens/DeleteAccountScreen";
import { ChangePasswordScreen } from "@coco/shared/screens/ChangePasswordScreen";
import { PaymentSettingsScreen } from "@/screens/Profile/screens/PaymentSettingsScreen";
import { DriverSettingsScreen } from "@/screens/Profile/screens/DriverSettingsScreen";
import { DriverAddScreen } from "@/screens/Profile/screens/DriverAddScreen";
import { BusinessScheduleScreen } from "@/screens/Profile/screens/BusinessScheduleScreen";
import { useAppStore } from "@coco/shared/hooks/useAppStore";
import { OrdersScreen } from "@/screens/Orders/OrdersScreen";
import { AgendaScreen } from "@/screens/Orders/AgendaScreen";
import { OrderDetailScreen } from "@/screens/Orders/OrderDetailScreen";
import { useOrdersRealtime } from "@coco/shared/hooks/supabase/useOrdersRealtime";
import { useOrderStore } from "@coco/shared/hooks/useOrderStore";
import {
	openFromPush,
	usePushNotifications,
} from "@coco/shared/hooks/usePushNotifications";
import { useNavigation } from "@react-navigation/native";

const RootStack = createStackNavigator();
const Tab = createBottomTabNavigator();

const TabNavigator = () => {
	const insets = useSafeAreaInsets();
	const { colors } = useTheme();
	useOrdersRealtime();
	const navigation = useNavigation<any>();
	// Los avisos de pedido traen orderId; el resto abre su pantalla según el tipo.
	usePushNotifications((data) =>
		openFromPush(navigation, data, {
			driver_accepted: "Drivers",
			driver_left: "Drivers",
			strike_warning: { name: "Tabs", params: { screen: "Pedidos" } },
			business_status: { name: "Tabs", params: { screen: "Perfil" } },
		}),
	);
	// Un negocio con citas ve su Agenda en lugar de Pedidos.
	const hasService = useAppStore(
		(state) => state.activeBusiness?.fulfillmentModes.includes("service") ?? false,
	);
	const pendingCount = useOrderStore(
		(state) => state.orders.filter((o) => o.status === "pending").length,
	);

	return (
		<Tab.Navigator
			screenOptions={({ route }) => ({
				headerShown: false,
				tabBarActiveTintColor: colors.businessBg,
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
				tabBarIcon: ({ focused, color, size }) => {
					let iconName: ComponentProps<typeof Ionicons>["name"];

					switch (route.name) {
						case "Inicio":
							iconName = focused ? "home" : "home-outline";
							break;
						case "Pedidos":
							iconName = hasService
								? focused
									? "calendar"
									: "calendar-outline"
								: focused
									? "receipt"
									: "receipt-outline";
							break;
						case "Catálogo":
							iconName = focused
								? "fast-food"
								: "fast-food-outline";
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
			<Tab.Screen name="Inicio" component={DashboardScreen} />
			<Tab.Screen
				name="Pedidos"
				component={hasService ? AgendaScreen : OrdersScreen}
				options={{
					tabBarLabel: hasService ? "Agenda" : "Pedidos",
					tabBarBadge: pendingCount > 0 ? pendingCount : undefined,
					tabBarBadgeStyle: { backgroundColor: colors.warning },
				}}
			/>
			<Tab.Screen name="Catálogo" component={CatalogScreen} />
			<Tab.Screen name="Perfil" component={ProfileScreen}></Tab.Screen>
		</Tab.Navigator>
	);
};

export const MainNavigator = () => {
	const { colors } = useTheme();

	// 🌟 1. Función generadora para abstraer el boilerplate de las opciones
	const getScreenOptions = (
		defaultTitle: string,
		presentation: "card" | "modal" = "card",
	) => {
		return ({ route }: any): StackNavigationOptions => ({
			headerShown: false,
			title: route.params?.title || defaultTitle,
			headerTintColor: colors.businessBg,
			headerTitleStyle: {
				fontWeight: FontWeight.bold,
				fontSize: FontSize.lg,
				color: colors.textPrimaryLight,
			},
			headerBackTitle: "",
			presentation: presentation,
			...(presentation === "modal" && { animation: "slide_from_bottom" }),
			headerStyle: {
				backgroundColor: colors.surfaceLight,
				elevation: 0,
				shadowOpacity: 0,
				borderBottomWidth: 1,
				borderBottomColor: colors.borderLight,
			},
		});
	};

	return (
		<RootStack.Navigator
			screenOptions={{
				headerShown: false,
				cardStyle: { backgroundColor: colors.surfaceLight },
			}}
		>
			<RootStack.Screen name="Tabs" component={TabNavigator} />

			{/* 🌟 2. Reducción drástica de código repetido */}
			<RootStack.Screen
				name="BusinessSetup"
				component={BusinessSetupScreen}
				options={getScreenOptions("Configurar Negocio")}
			/>

			<RootStack.Screen
				name="ProductForm"
				component={ProductForm}
				options={getScreenOptions("Producto")}
			/>

			<RootStack.Screen
				name="ProductPicker"
				component={ProductPicker}
				options={getScreenOptions("Seleccionar Productos", "modal")}
			/>
			<RootStack.Screen
				name="ModifierGroupPicker"
				component={ModifierGroupPicker}
				options={getScreenOptions(
					"Seleccionar Grupos de Modificadores",
					"modal",
				)}
			/>
			<RootStack.Screen
				name="CrossSellItemsConfig"
				component={CrossSellItemsConfig}
				options={getScreenOptions("Configuración de producto", "modal")}
			/>
			<RootStack.Screen
				name="SectionPicker"
				component={SectionPicker}
				options={getScreenOptions("Seleccionar Secciones", "modal")}
			/>

			<RootStack.Screen
				name="ModifierPicker"
				component={ModifierPicker}
				options={getScreenOptions("Seleccionar Modificadores", "modal")}
			/>

			<RootStack.Screen
				name="ModifierForm"
				component={ModifierForm}
				options={getScreenOptions("Seleccionar modificador", "modal")}
			/>

			<RootStack.Screen
				name="SectionForm"
				component={SectionForm}
				options={getScreenOptions("Formulario de Sección", "modal")}
			/>

			<RootStack.Screen
				name="ModifierGroupForm"
				component={ModifierGroupForm}
				options={getScreenOptions(
					"Formulario de Grupo de Modificadores",
					"modal",
				)}
			/>
			<RootStack.Screen
				name="CrossSellAssociation"
				component={CrossSellAssociation}
				options={getScreenOptions(
					"Formulario de Grupo de Modificadores",
					"modal",
				)}
			/>
			<RootStack.Screen
				name="UserSetup"
				component={UserSetupScreen}
				options={getScreenOptions("Editar Perfil", "modal")}
			/>
			<RootStack.Screen
				name="OrderDetail"
				component={OrderDetailScreen}
				options={getScreenOptions("Pedido")}
			/>
			<RootStack.Screen
				name="Drivers"
				component={DriversScreen}
				options={getScreenOptions("Mis repartidores")}
			/>
			<RootStack.Screen
				name="PaymentSettings"
				component={PaymentSettingsScreen}
				options={getScreenOptions("Apartado y cobros")}
			/>
			<RootStack.Screen
				name="DriverSettings"
				component={DriverSettingsScreen}
				options={getScreenOptions("Repartidor")}
			/>
			<RootStack.Screen
				name="DriverAdd"
				component={DriverAddScreen}
				options={getScreenOptions("Agregar repartidor", "modal")}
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
			<RootStack.Screen
				name="BusinessSchedule"
				component={BusinessScheduleScreen}
				options={getScreenOptions("Editar Perfil", "modal")}
			/>
		</RootStack.Navigator>
	);
};
