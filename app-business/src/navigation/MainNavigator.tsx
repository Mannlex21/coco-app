import type { WebRoutes } from "@coco/shared/navigation/webLinking";
import { webCardStyle } from "@coco/shared/navigation/webCardStyle";
import { BootHold, useBootPending } from "@coco/shared/hooks/useBootPending";
import { InboxScreen } from "@coco/shared/screens/InboxScreen";
import { useInboxSync } from "@coco/shared/hooks/useInbox";
import React, { useEffect } from "react";
import { useBusinessStore } from "@coco/shared/hooks/useBusinessStore";
import { createBottomTabNavigator } from "@react-navigation/bottom-tabs";
import {
	createStackNavigator,
	StackNavigationOptions,
} from "@react-navigation/stack";
import { FloatingTabBar } from "@coco/shared/components/FloatingTabBar";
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
import { VariantForm } from "@/screens/Catalog/Tabs/Products/components/VariantForm";
import { ModifierPicker } from "@/screens/Catalog/Tabs/ModifiersGroup/components/ModifierPicker";
import { ModifierGroupForm } from "@/screens/Catalog/Tabs/ModifiersGroup/ModifierGroupForm";
import { AddItemScreen } from "@/screens/Catalog/components/AddItemScreen";
import { LinkedOrderScreen } from "@/screens/Catalog/components/LinkedOrderScreen";
import { SectionProductsOrder } from "@/screens/Catalog/Tabs/Sections/components/SectionProductsOrder";
import { SectionsOrder } from "@/screens/Catalog/Tabs/Sections/components/SectionsOrder";
import { ModifierGroupPicker } from "@/screens/Catalog/Tabs/ModifiersGroup/components/ModifierGroupPicker";
import { CrossSellAssociation } from "@/screens/Catalog/Tabs/CrossSells/CrossSellAssociation";
import { CrossSellItemsConfig } from "@/screens/Catalog/Tabs/CrossSells/CrossSellItemsConfig";
import { DriversScreen } from "@/screens/Profile/screens/DriversScreen";
import { LegalScreen } from "@coco/shared/screens/LegalScreen";
import { SuspendedScreen } from "@coco/shared/screens/SuspendedScreen";
import { NotificationsScreen } from "@coco/shared/screens/NotificationsScreen";
import { DeleteAccountScreen } from "@coco/shared/screens/DeleteAccountScreen";
import { CardsScreen } from "@coco/shared/screens/CardsScreen";
import { ChangePasswordScreen } from "@coco/shared/screens/ChangePasswordScreen";
import { ReviewsScreen } from "@/screens/Reviews/ReviewsScreen";
import { ToneScreen } from "@coco/shared/screens/ToneScreen";
import { DepositSettingsScreen } from "@/screens/Profile/screens/DepositSettingsScreen";
import { PaymentSettingsScreen } from "@/screens/Profile/screens/PaymentSettingsScreen";
import { DriverSettingsScreen } from "@/screens/Profile/screens/DriverSettingsScreen";
import { DriverAddScreen } from "@/screens/Profile/screens/DriverAddScreen";
import { StaffScreen } from "@/screens/Profile/screens/StaffScreen";
import { StaffAddScreen } from "@/screens/Profile/screens/StaffAddScreen";
import { StaffDetailScreen } from "@/screens/Profile/screens/StaffDetailScreen";
import { StaffActivityScreen } from "@/screens/Profile/screens/StaffActivityScreen";
import { MyStaffScreen } from "@/screens/Profile/screens/MyStaffScreen";
import { usePermission, useShiftClock, useStaffAccessStore, useStaffGate } from "@coco/shared/hooks/useStaffAccess";
import { OutOfShiftScreen } from "@/screens/Access/OutOfShiftScreen";
import { useMyStaffMemberships } from "@coco/shared/hooks/supabase/useMyStaffMemberships";
import { BusinessScheduleScreen } from "@/screens/Profile/screens/BusinessScheduleScreen";
import { BusinessCoverageScreen } from "@/screens/Profile/screens/BusinessCoverageScreen";
import { useAddressGate } from "@coco/shared/hooks/useAddresses";
import { AddressGatePending, AddressRequiredScreen } from "@coco/shared/screens/AddressRequiredScreen";
import { AddressesScreen } from "@coco/shared/screens/AddressesScreen";
import { AddressFormScreen } from "@coco/shared/screens/AddressFormScreen";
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

const TONE_SOUNDS = {
	negocio_1_timbre: require("../../assets/sounds/negocio_1_timbre.wav"),
	negocio_2_campanitas: require("../../assets/sounds/negocio_2_campanitas.wav"),
	negocio_3_mostrador: require("../../assets/sounds/negocio_3_mostrador.wav"),
	negocio_4_recepcion: require("../../assets/sounds/negocio_4_recepcion.wav"),
	negocio_5_marimba: require("../../assets/sounds/negocio_5_marimba.wav"),
	negocio_6_caja: require("../../assets/sounds/negocio_6_caja.wav"),
	negocio_7_burbujas: require("../../assets/sounds/negocio_7_burbujas.wav"),
	negocio_8_arpa: require("../../assets/sounds/negocio_8_arpa.wav"),
};

// Web: la dirección de cada pantalla (ver shared/navigation/webLinking). Una pantalla nueva se agrega aquí.
export const WEB_ROUTES: WebRoutes = {
	tabs: {
		Inicio: "",
		Pedidos: "pedidos",
		Agenda: "agenda",
		"Catálogo": "catalogo",
		Perfil: "perfil",
	},
	screens: {
		OrderDetail: "pedidos/:orderId",
		BusinessSetup: "negocio/datos",
		BusinessSchedule: "negocio/horario",
		BusinessCoverage: "negocio/zonas",
		PaymentSettings: "negocio/saldo",
		DepositSettings: "negocio/anticipos",
		Reviews: "negocio/calificaciones",
		Tone: "cuenta/tono",
		ProductForm: "catalogo/producto",
		ProductPicker: "catalogo/elegir-productos",
		VariantForm: "catalogo/variante",
		SectionForm: "catalogo/seccion",
		SectionsOrder: "catalogo/ordenar-secciones",
		SectionProductsOrder: "catalogo/ordenar-productos",
		ModifierGroupForm: "catalogo/grupo",
		ModifierGroupPicker: "catalogo/elegir-grupos",
		ModifierForm: "catalogo/modificador",
		ModifierPicker: "catalogo/elegir-modificadores",
		CrossSellAssociation: "catalogo/sugerencias",
		CrossSellItemsConfig: "catalogo/sugerencia",
		AddItem: "catalogo/agregar",
		LinkedOrder: "catalogo/ordenar",
		Drivers: "repartidores",
		DriverSettings: "repartidores/detalle",
		DriverAdd: "repartidores/agregar",
		Staff: "trabajadores",
		StaffAdd: "trabajadores/agregar",
		StaffDetail: "trabajadores/detalle",
		StaffActivity: "trabajadores/actividad",
		MyStaff: "trabajar",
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

const RootStack = createStackNavigator();
const Tab = createBottomTabNavigator();

const TAB_ICONS: Record<string, [any, any]> = {
	Inicio: ["home-outline", "home"],
	Agenda: ["calendar-outline", "calendar"],
	"Catálogo": ["grid-outline", "grid"],
	Perfil: ["person-outline", "person"],
};

const TabNavigator = () => {
	const { colors } = useTheme();
	useOrdersRealtime();
	const navigation = useNavigation<any>();
	// Los avisos de pedido traen orderId; el resto abre su pantalla según el tipo.
	const isStaffMode = useAppStore((s) => s.accessMode === "staff");
	// Cada modo abre solo sus pantallas: lo del empleado en modo empleado, lo del dueño en modo dueño.
	useInboxSync();
	usePushNotifications((data) =>
		openFromPush(navigation, data, {
			driver_accepted: "Drivers",
			driver_left: "Drivers",
			...(isStaffMode
				? { staff_invitation: "MyStaff", staff_removed: "MyStaff", staff_status: "MyStaff" }
				: { staff_joined: "Staff", staff_left: "Staff" }),
			strike_warning: { name: "Tabs", params: { screen: "Pedidos" } },
			business_status: { name: "Tabs", params: { screen: "Perfil" } },
		}), "business");
	// Solo citas: la Agenda ocupa el botón de Pedidos. Citas y productos: la Agenda tiene su propia pestaña.
	const hasService = useAppStore(
		(state) => state.activeBusiness?.fulfillmentModes.includes("service") ?? false,
	);
	const hasProducts = useAppStore(
		(state) => state.activeBusiness?.fulfillmentModes.some((m) => m !== "service") ?? true,
	);
	const agendaTab = hasService && hasProducts;
	const onlyAgenda = hasService && !hasProducts;
	const canOrders = usePermission("orders_view");
	const canCatalog = usePermission("catalog_view");
	const pendingCount = useOrderStore(
		(state) => state.orders.filter((o) => o.status === "pending" && (!agendaTab || o.fulfillment !== "service")).length,
	);
	const pendingAppointments = useOrderStore(
		(state) => state.orders.filter((o) => o.status === "pending" && o.fulfillment === "service").length,
	);

	// El loader cubre las pestañas mientras llegan los pedidos (de ellos salen las tarjetas de Inicio): así no se ve cómo
	// se acomodan y se redimensionan. Dura lo que tarde la carga (sin máximo: useOrdersRealtime marca la carga como
	// terminada con o sin error) y, mínimo, una vuelta de la animación. Sin negocio activo no hay pedidos que esperar.
	const hasBusiness = useAppStore((state) => !!state.activeBusiness?.id);
	const ordersLoaded = useOrderStore((state) => state.loaded);
	useBootPending(hasBusiness && !ordersLoaded);

	return (
		<>
		<Tab.Navigator
			tabBar={(props) => (
				<FloatingTabBar
					{...props}
					accent={colors.businessBg}
					roundRoute="Pedidos"
					roundIcon={onlyAgenda ? "calendar-outline" : "receipt-outline"}
					roundIconActive={onlyAgenda ? "calendar" : "receipt"}
					badges={{ Agenda: pendingAppointments || undefined }}
					roundBadge={pendingCount > 0 ? pendingCount : undefined}
					icons={TAB_ICONS}
				/>
			)}
			screenOptions={{ headerShown: false }}
		>
			<Tab.Screen name="Inicio" component={DashboardScreen} />
			{canOrders && (
				<Tab.Screen
					name="Pedidos"
					component={onlyAgenda ? AgendaScreen : OrdersScreen}
					options={{
						tabBarLabel: onlyAgenda ? "Agenda" : "Pedidos",
					}}
				/>
			)}
			{canOrders && agendaTab && <Tab.Screen name="Agenda" component={AgendaScreen} />}
			{canCatalog && <Tab.Screen name="Catálogo" component={CatalogScreen} />}
			<Tab.Screen name="Perfil" component={ProfileScreen}></Tab.Screen>
		</Tab.Navigator>
		</>
	);
};

export const MainNavigator = () => {
	const { colors } = useTheme();
	const suspended = useAppStore((state) => state.user?.status === "suspended");
	// Mis vínculos como trabajador, en vivo (un cambio de permisos u horario se ve al instante) y el reloj de turnos.
	useMyStaffMemberships({ sync: true });
	useShiftClock();
	const { isStaffMode, loaded, blocked, onShiftLinks } = useStaffGate();
	// El dueño necesita su dirección con estado y municipio; el empleado no (depende del negocio).
	const { missing: missingAddress, pending: addressPending } = useAddressGate(!isStaffMode);
	const activeBusinessId = useAppStore((state) => state.activeBusiness?.id);
	const businesses = useBusinessStore((state) => state.businesses);
	const setActiveBusiness = useAppStore((state) => state.setActiveBusiness);
	const now = useStaffAccessStore((state) => state.now);
	// Como empleado, si el negocio activo salió de turno pero otro sigue en turno, se pasa a ese.
	useEffect(() => {
		if (!isStaffMode || !activeBusinessId || onShiftLinks.length === 0) return;
		if (onShiftLinks.some((m) => m.businessId === activeBusinessId)) return;
		const next = businesses.find((b) => onShiftLinks.some((m) => m.businessId === b.id));
		if (next) setActiveBusiness(next);
	}, [isStaffMode, activeBusinessId, onShiftLinks, businesses, setActiveBusiness, now]);
	if (suspended) return <SuspendedScreen />;
	if (isStaffMode && !loaded) {
		return <BootHold />;
	}
	if (blocked) return <OutOfShiftScreen />;
	if (addressPending) return <AddressGatePending />;
	if (missingAddress) return <AddressRequiredScreen />;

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
				cardStyle: [{ backgroundColor: colors.surfaceLight }, webCardStyle],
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
				name="SectionsOrder"
				component={SectionsOrder}
				options={getScreenOptions("Ordenar secciones", "modal")}
			/>
			<RootStack.Screen
				name="SectionProductsOrder"
				component={SectionProductsOrder}
				options={getScreenOptions("Ordenar productos", "modal")}
			/>
			<RootStack.Screen
				name="AddItem"
				component={AddItemScreen}
				options={getScreenOptions("Agregar", "modal")}
			/>
			<RootStack.Screen
				name="LinkedOrder"
				component={LinkedOrderScreen}
				options={getScreenOptions("Ordenar", "modal")}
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
				name="VariantForm"
				component={VariantForm}
				options={getScreenOptions("Variante", "modal")}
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
			<RootStack.Screen name="Staff" component={StaffScreen} options={getScreenOptions("Trabajadores")} />
			<RootStack.Screen name="StaffAdd" component={StaffAddScreen} options={getScreenOptions("Agregar trabajador", "modal")} />
			<RootStack.Screen name="StaffDetail" component={StaffDetailScreen} options={getScreenOptions("Trabajador")} />
			<RootStack.Screen name="StaffActivity" component={StaffActivityScreen} options={getScreenOptions("Actividad del equipo")} />
			<RootStack.Screen name="MyStaff" component={MyStaffScreen} options={getScreenOptions("Trabajar en un negocio")} />
			<RootStack.Screen name="Tone" options={getScreenOptions("Tono de avisos")}>
				{(props) => <ToneScreen {...props} role="business" sounds={TONE_SOUNDS} />}
			</RootStack.Screen>
			<RootStack.Screen
				name="PaymentSettings"
				component={PaymentSettingsScreen}
				options={getScreenOptions("Saldo y movimientos")}
			/>
			<RootStack.Screen
				name="DepositSettings"
				component={DepositSettingsScreen}
				options={getScreenOptions("Apartado y anticipos")}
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
			<RootStack.Screen name="Inbox" component={InboxScreen} options={getScreenOptions("Notificaciones")} />
			<RootStack.Screen
				name="NotificationPrefs"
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
				name="Reviews"
				component={ReviewsScreen}
				options={getScreenOptions("Calificaciones")}
			/>
			<RootStack.Screen
				name="BusinessSchedule"
				component={BusinessScheduleScreen}
				options={getScreenOptions("Editar Perfil", "modal")}
			/>
			<RootStack.Screen name="BusinessCoverage" component={BusinessCoverageScreen} options={getScreenOptions("Zonas que atiendes")} />
			<RootStack.Screen name="Cards" component={CardsScreen} options={getScreenOptions("Tarjetas y cuenta bancaria")} />
			<RootStack.Screen name="Addresses" component={AddressesScreen} options={getScreenOptions("Direcciones")} />
			<RootStack.Screen name="AddressForm" component={AddressFormScreen} options={getScreenOptions("Dirección")} />
		</RootStack.Navigator>
	);
};
