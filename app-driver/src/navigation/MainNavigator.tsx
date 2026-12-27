import type { WebRoutes } from "@coco/shared/navigation/webLinking";
import { webCardStyle } from "@coco/shared/navigation/webCardStyle";
import { useBootPending } from "@coco/shared/hooks/useBootPending";
import { InboxScreen } from "@coco/shared/screens/InboxScreen";
import { useInboxSync } from "@coco/shared/hooks/useInbox";
import React, { useEffect, useState } from "react";
import { Notifications } from "@coco/shared/native/notifications";
import { Platform } from "react-native";
import { createBottomTabNavigator } from "@react-navigation/bottom-tabs";
import {
	createStackNavigator,
	StackNavigationOptions,
} from "@react-navigation/stack";
import { useNavigation } from "@react-navigation/native";
import { FloatingTabBar } from "@coco/shared/components/FloatingTabBar";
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
import { CardsScreen } from "@coco/shared/screens/CardsScreen";
import { ChangePasswordScreen } from "@coco/shared/screens/ChangePasswordScreen";
import { LocationOffBanner } from "@/components/LocationOffBanner";
import { TopNavLayout } from "@/components/TopNav";
import { ProfileShell } from "@coco/shared/components/profile/ProfileShell";
import { PAGE, PageColumn } from "@coco/shared/components/WideLayout";
import { useSectionOptions } from "@coco/shared/components/profile/ProfileShell";
import { useIsWide } from "@coco/shared/hooks/useIsTablet";
import { useDriverSync } from "@/hooks/useDriverSync";
import { useLocationTracking } from "@/hooks/useLocationTracking";
import { TONE_SOUNDS, useOfferSound } from "@/hooks/useOfferSound";
import { isOffer, isActive, useDriverStore } from "@/hooks/useDriverStore";
import { DashboardScreen } from "@/screens/Dashboard/DashboardScreen";
import { OrdersScreen } from "@/screens/Orders/OrdersScreen";
import { OrderDetailScreen } from "@/screens/Orders/OrderDetailScreen";
import { RouteScreen } from "@/screens/Orders/RouteScreen";
import { OfferAlert } from "@/components/OfferAlert";
import { useDriverActions } from "@/hooks/useDriverActions";
import { useDialog } from "@coco/shared/providers/DialogContext";
import { ProfileScreen } from "@/screens/Profile/ProfileScreen";
import { MyCodeScreen } from "@/screens/Profile/screens/MyCodeScreen";
import { BusinessesScreen } from "@/screens/Profile/screens/BusinessesScreen";
import { useVehicles } from "@/hooks/useVehicles";
import { VehicleOnboardingScreen } from "@/screens/Start/VehicleOnboardingScreen";
import { ToneScreen } from "@coco/shared/screens/ToneScreen";
import { ReviewsScreen } from "@/screens/Reviews/ReviewsScreen";
import { BillingScreen } from "@coco/shared/screens/BillingScreen";
import { VehiclesScreen } from "@/screens/Profile/screens/VehiclesScreen";
import { CoverageScreen } from "@/screens/Profile/screens/CoverageScreen";
import { SuspendedScreen } from "@coco/shared/screens/SuspendedScreen";
import { ConnectivityBanner } from "@coco/shared/components/ConnectivityBanner";
import { useAppStore } from "@coco/shared/hooks/useAppStore";
import { useAddressGate } from "@coco/shared/hooks/useAddresses";
import { AddressGatePending, AddressRequiredScreen } from "@coco/shared/screens/AddressRequiredScreen";
import { AddressesScreen } from "@coco/shared/screens/AddressesScreen";
import { AddressFormScreen } from "@coco/shared/screens/AddressFormScreen";

// Web: la dirección de cada pantalla (ver shared/navigation/webLinking). Una pantalla nueva se agrega aquí.
export const WEB_ROUTES: WebRoutes = {
	tabs: {
		Inicio: "",
		Pedidos: "pedidos",
		Perfil: "perfil",
	},
	screens: {
		OrderDetail: "pedidos/:orderId",
		MyRoute: "mi-ruta",
		MyCode: "mi-codigo",
		Businesses: "negocios",
		Vehicles: "vehiculos",
		Billing: "cobros",
		Tone: "cuenta/tono",
		Coverage: "zonas",
		Reviews: "calificaciones",
		UserSetup: "cuenta/editar",
		Legal: "legal",
		Inbox: "notificaciones",
		NotificationPrefs: "cuenta/notificaciones",
		DeleteAccount: "cuenta/eliminar",
		ChangePassword: "cuenta/contrasena",
		Cards: "cuenta/tarjetas",
		Addresses: "cuenta/direcciones",
		AddressForm: "cuenta/direccion",
	},
};

// En tablet y computadora las pantallas se centran o llevan el menú del perfil al lado, sin tocarlas.
const profile = ({ children }: { children: React.ReactNode }) => <ProfileShell menu={<ProfileScreen />}>{children}</ProfileShell>;
const centered = (max: number) =>
	function Centered({ children }: { children: React.ReactNode }) {
		return <PageColumn max={max}>{children}</PageColumn>;
	};
const narrow = centered(PAGE.narrow);
const split = centered(PAGE.split);

const ProfileTab = () => {
	const wide = useIsWide();
	return <ProfileShell menu={<ProfileScreen />}>{wide ? <UserSetupScreen embedded /> : <ProfileScreen />}</ProfileShell>;
};

const RootStack = createStackNavigator();
const Tab = createBottomTabNavigator();

const TAB_ICONS: Record<string, [any, any]> = {
	Inicio: ["home-outline", "home"],
	Perfil: ["person-outline", "person"],
};

const TabNavigator = () => {
	const { colors } = useTheme();
	const navigation = useNavigation<any>();
	const wide = useIsWide();
	useDriverSync();
	const { refreshOrder, acceptOffer, rejectOffer } = useDriverActions();
	const { showDialog } = useDialog();
	useLocationTracking();
	useOfferSound();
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
	// Botones de la notificación de oferta. Abren la app: cerrada, un botón en segundo plano no haría nada.
	useEffect(() => {
		if (!PUSH_SUPPORTED) return;
		Notifications.setNotificationCategoryAsync("order_offer", [
			{ identifier: "reject", buttonTitle: "Rechazar", options: { opensAppToForeground: true } },
			{ identifier: "accept", buttonTitle: "Aceptar", options: { opensAppToForeground: true } },
		]).catch((err) => console.error("Error creando los botones de oferta:", err));
	}, []);
	const answerOffer = async (orderId: string, action: "accept" | "reject") => {
		try {
			if (action === "reject") return await rejectOffer(orderId);
			const order = await refreshOrder(orderId);
			// Un mandado lleva dinero y contraoferta: se decide en su detalle.
			if (!order || order.kind === "errand" || !isOffer(order)) return navigation.navigate("OrderDetail", { orderId });
			await acceptOffer(orderId);
			navigation.navigate("MyRoute");
		} catch (err: any) {
			showDialog({ title: "No se pudo completar", message: err?.message ?? "Inténtalo de nuevo.", intent: "error" });
		}
	};
	useInboxSync();
	// Los avisos de pedido traen orderId; el resto abre su pantalla según el tipo.
	usePushNotifications((data, action) => {
		if (data.type === "order_offer" && typeof data.orderId === "string" && (action === "accept" || action === "reject")) {
			return void answerOffer(data.orderId, action);
		}
		openFromPush(navigation, data, {
			driver_invitation: "Businesses",
			link_updated: "Businesses",
		});
	}, "driver");

	const offersCount = useDriverStore(
		(state) => state.orders.filter(isOffer).length,
	);
	const activeCount = useDriverStore(
		(state) => state.orders.filter(isActive).length,
	);
	const invitations = useDriverStore(
		(state) => state.links.filter((l) => l.status === "pending").length,
	);
	// El loader de Coco cubre las pestañas hasta que llega la primera carga (pedidos, vínculos y disponibilidad).
	const driverLoaded = useDriverStore((state) => state.loaded);
	useBootPending(!driverLoaded);

	return (
		<>
		<ConnectivityBanner message="Sin conexión: no recibirás pedidos hasta que vuelva el internet." />
		<OfferAlert navigation={navigation} />
		<Tab.Navigator
			// En pantalla ancha las pestañas van arriba (TopNav).
			tabBar={(props) => wide ? null : (
				<FloatingTabBar
					{...props}
					accent={colors.driverBg}
					roundRoute="Pedidos"
					roundIcon="receipt-outline"
					roundIconActive="receipt"
					roundBadge={
						offersCount + activeCount > 0
							? offersCount + activeCount
							: undefined
					}
					badges={{ Perfil: invitations }}
					icons={TAB_ICONS}
				/>
			)}
			screenOptions={{ headerShown: false }}
		>
			<Tab.Screen name="Inicio" component={DashboardScreen} />
			<Tab.Screen name="Pedidos" component={OrdersScreen} />
			<Tab.Screen name="Perfil" component={ProfileTab} />
		</Tab.Navigator>
		</>
	);
};

export const MainNavigator = () => {
	const section = useSectionOptions();
	const { colors } = useTheme();
	const suspended = useAppStore((state) => state.user?.status === "suspended");
	// Primer paso del repartidor: con qué vehículo trabaja (se puede omitir).
	const { vehicles, loaded: vehiclesLoaded, save: saveVehicle } = useVehicles();
	const [skippedVehicle, setSkippedVehicle] = useState(false);
	// Dirección con estado y municipio obligatoria (su zona entra a «Zonas donde trabajas»).
	const { missing: missingAddress, pending: addressPending } = useAddressGate();
	if (suspended) return <SuspendedScreen />;
	if (addressPending) return <AddressGatePending />;
	if (missingAddress) return <PageColumn max={PAGE.split}><AddressRequiredScreen /></PageColumn>;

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

	if (vehiclesLoaded && vehicles.length === 0 && !skippedVehicle) {
		return (
			<PageColumn max={PAGE.narrow}>
				<VehicleOnboardingScreen save={saveVehicle} onSkip={() => setSkippedVehicle(true)} />
			</PageColumn>
		);
	}

	return (
		<>
			<LocationOffBanner />
			<RootStack.Navigator
				layout={(props) => <TopNavLayout {...props} />}
				screenOptions={{
					headerShown: false,
					cardStyle: [{ backgroundColor: colors.surfaceLight }, webCardStyle],
				}}
			>
				<RootStack.Screen name="Tabs" component={TabNavigator} />
				<RootStack.Screen
					name="OrderDetail"
					component={OrderDetailScreen}
					options={getScreenOptions("Pedido")}
				/>
				<RootStack.Screen name="MyRoute" component={RouteScreen} options={getScreenOptions("Mi ruta")} />
				<RootStack.Screen
					name="MyCode" layout={profile}
					component={MyCodeScreen}
					options={section(getScreenOptions("Mi código"))}
				/>
				<RootStack.Screen
					name="Businesses" layout={profile}
					component={BusinessesScreen}
					options={section(getScreenOptions("Mis negocios"))}
				/>
				<RootStack.Screen
					name="Vehicles" layout={profile}
					component={VehiclesScreen}
					options={section(getScreenOptions("Mis vehículos"))}
				/>
				<RootStack.Screen name="Billing" layout={profile} component={BillingScreen} options={section(getScreenOptions("Mis cobros"))} />
				<RootStack.Screen name="Tone" layout={profile} options={section(getScreenOptions("Tono de avisos"))}>
					{(props) => <ToneScreen {...props} role="driver" sounds={TONE_SOUNDS} />}
				</RootStack.Screen>
				<RootStack.Screen
					name="Coverage" layout={profile}
					component={CoverageScreen}
					options={section(getScreenOptions("Zonas donde trabajas"))}
				/>
				<RootStack.Screen
					name="UserSetup" layout={profile}
					component={UserSetupScreen}
					options={section(getScreenOptions("Editar Perfil", "modal"))}
				/>
				<RootStack.Screen
					name="Legal" layout={profile}
					component={LegalScreen}
					options={section(getScreenOptions("Legal"))}
				/>
				<RootStack.Screen name="Reviews" layout={narrow} component={ReviewsScreen} options={getScreenOptions("Calificaciones")} />
				<RootStack.Screen name="Inbox" layout={profile} component={InboxScreen} options={section(getScreenOptions("Notificaciones"))} />
				<RootStack.Screen
					name="NotificationPrefs" layout={profile}
					component={NotificationsScreen}
					options={section(getScreenOptions("Notificaciones"))}
				/>
				<RootStack.Screen
					name="DeleteAccount" layout={profile}
					component={DeleteAccountScreen}
					options={section(getScreenOptions("Eliminar cuenta"))}
				/>
				<RootStack.Screen
					name="ChangePassword" layout={profile}
					component={ChangePasswordScreen}
					options={section(getScreenOptions("Cambiar contraseña"))}
				/>
				<RootStack.Screen name="Cards" layout={profile} component={CardsScreen} options={section(getScreenOptions("Tarjetas y cuenta bancaria"))} />
				<RootStack.Screen name="Addresses" layout={profile} component={AddressesScreen} options={section(getScreenOptions("Direcciones"))} />
				<RootStack.Screen name="AddressForm" layout={split} component={AddressFormScreen} options={getScreenOptions("Dirección")} />
			</RootStack.Navigator>
		</>
	);
};
