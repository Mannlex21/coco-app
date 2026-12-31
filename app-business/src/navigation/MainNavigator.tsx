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
import { FontSize, FontWeight } from "@coco/shared/config/theme";
import { CatalogScreen } from "@/screens/Catalog/CatalogScreen";
import { useTheme } from "@coco/shared/hooks/useTheme";
import { ProfileScreen, ProfileShell } from "@/screens/Profile/ProfileScreen";
import { BusinessCoverageSection, BusinessScheduleSection, BusinessSetupSection } from "@/screens/Profile/BusinessSections";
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
import { BusinessStampCardScreen } from "@/screens/Profile/screens/BusinessStampCardScreen";
import { KitchenScreensScreen } from "@/screens/Profile/screens/KitchenScreensScreen";
import { TableSignsScreen } from "@/screens/Profile/screens/TableSignsScreen";
import { TablesScreen } from "@/screens/Tables/TablesScreen";
import { TableAccountScreen, TableMenuScreen } from "@/screens/Tables/TableScreens";
import { KitchenScreen } from "@/screens/Kitchen/KitchenScreen";
import { AdsScreen } from "@/screens/Ads/AdsScreen";
import { AdBannerFormScreen } from "@/screens/Ads/AdBannerFormScreen";
import { AdCampaignScreen } from "@/screens/Ads/AdCampaignScreen";
import { AdSaldoScreen } from "@/screens/Ads/AdSaldoScreen";
import { PaymentSettingsScreen } from "@/screens/Profile/screens/PaymentSettingsScreen";
import { DriverSettingsScreen } from "@/screens/Profile/screens/DriverSettingsScreen";
import { DriverAddScreen } from "@/screens/Profile/screens/DriverAddScreen";
import { StaffScreen } from "@/screens/Profile/screens/StaffScreen";
import { StaffAddScreen } from "@/screens/Profile/screens/StaffAddScreen";
import { StaffDetailScreen } from "@/screens/Profile/screens/StaffDetailScreen";
import { StaffActivityScreen } from "@/screens/Profile/screens/StaffActivityScreen";
import { MyStaffScreen } from "@/screens/Profile/screens/MyStaffScreen";
import { MyBusinessesScreen } from "@/screens/Profile/screens/MyBusinessesScreen";
import { useShiftClock, useStaffAccessStore, useStaffGate } from "@coco/shared/hooks/useStaffAccess";
import { OutOfShiftScreen } from "@/screens/Access/OutOfShiftScreen";
import { useMyStaffMemberships } from "@coco/shared/hooks/supabase/useMyStaffMemberships";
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
import { useSectionOptions } from "@coco/shared/components/profile/ProfileShell";
import { useIsWide } from "@coco/shared/hooks/useIsTablet";
import { PAGE, PageColumn } from "@coco/shared/components/WideLayout";
import { useBusinessTabs } from "@/hooks/useBusinessTabs";
import { useDeviceAccount } from "@/hooks/useDeviceAccount";
import { useSupabaseContext } from "@coco/shared/providers/SupabaseContext";
import { TopNavLayout } from "@/components/TopNav";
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
		Mesas: "mesas",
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
		StampCard: "negocio/sellos",
		KitchenScreens: "negocio/comanda",
		TableSigns: "negocio/carteles",
		TableAccount: "mesas/cuenta",
		TableMenu: "mesas/menu",
		Kitchen: "cocina",
		Ads: "negocio/anuncios",
		AdNew: "negocio/anuncios/nuevo",
		AdCampaign: "negocio/anuncios/destacar",
		AdSaldo: "negocio/anuncios/saldo",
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
		MyBusinesses: "negocios",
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

// En tablet y computadora las secciones de Perfil llevan su menú al lado, sin tocar las pantallas.
const profile = ({ children }: { children: React.ReactNode }) => <ProfileShell>{children}</ProfileShell>;

// Las demás pantallas solo se centran: formulario o lista, dos columnas, o rejilla.
const centered = (max: number) =>
	function Centered({ children }: { children: React.ReactNode }) {
		return <PageColumn max={max}>{children}</PageColumn>;
	};
const narrow = centered(PAGE.narrow);
const split = centered(PAGE.split);

const RootStack = createStackNavigator();
const Tab = createBottomTabNavigator();

const TAB_ICONS: Record<string, [any, any]> = {
	Inicio: ["home-outline", "home"],
	Mesas: ["restaurant-outline", "restaurant"],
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
				: { staff_joined: "Staff", staff_left: "Staff", ad_review: "Ads" }),
			strike_warning: { name: "Tabs", params: { screen: "Pedidos" } },
			business_status: { name: "Tabs", params: { screen: "Perfil" } },
		}), "business");
	const { agendaTab, onlyAgenda, canOrders, canCatalog, hasTables, onlyTables, pendingCount, pendingAppointments } = useBusinessTabs();
	const wide = useIsWide();

	// El loader cubre las pestañas mientras llegan los pedidos (de ellos salen las tarjetas de Inicio): así no se ve cómo
	// se acomodan y se redimensionan. Dura lo que tarde la carga (sin máximo: useOrdersRealtime marca la carga como
	// terminada con o sin error) y, mínimo, una vuelta de la animación. Sin negocio activo no hay pedidos que esperar.
	const hasBusiness = useAppStore((state) => !!state.activeBusiness?.id);
	const ordersLoaded = useOrderStore((state) => state.loaded);
	useBootPending(hasBusiness && !ordersLoaded);

	return (
		<>
		<Tab.Navigator
			// En pantalla ancha las pestañas van arriba (TopNav).
			tabBar={(props) => wide ? null : (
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
			{!onlyTables && <Tab.Screen name="Inicio" component={DashboardScreen} />}
			{hasTables && <Tab.Screen name="Mesas" component={TablesScreen} />}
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
	const section = useSectionOptions();
	const { colors } = useTheme();
	const suspended = useAppStore((state) => state.user?.status === "suspended");
	// Mis vínculos como trabajador, en vivo (un cambio de permisos u horario se ve al instante) y el reloj de turnos.
	const { refresh: refreshMemberships } = useMyStaffMemberships({ sync: true });
	useShiftClock();
	const { isStaffMode, loaded, blocked, onShiftLinks } = useStaffGate();
	// Una cuenta sin correo a la que le quitaron el vínculo no sirve para nada: sale sola. El aviso en vivo no llega al
	// borrar (Realtime no filtra los borrados), así que se vuelve a preguntar cada medio minuto. Suspendida no sale.
	const supabase = useSupabaseContext();
	const deviceAccount = useDeviceAccount();
	const removed = useStaffAccessStore((s) => deviceAccount && s.loaded && s.memberships.length === 0);
	useEffect(() => {
		if (!deviceAccount) return;
		const timer = setInterval(refreshMemberships, 30_000);
		return () => clearInterval(timer);
	}, [deviceAccount, refreshMemberships]);
	useEffect(() => {
		if (removed) void supabase.auth.signOut({ scope: "local" });
	}, [removed, supabase]);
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
	if (missingAddress) return <PageColumn max={PAGE.split}><AddressRequiredScreen /></PageColumn>;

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
			layout={(props) => <TopNavLayout {...props} />}
			screenOptions={{
				headerShown: false,
				cardStyle: [{ backgroundColor: colors.backgroundLight }, webCardStyle],
			}}
		>
			<RootStack.Screen name="Tabs" component={TabNavigator} />

			{/* 🌟 2. Reducción drástica de código repetido */}
			<RootStack.Screen
				name="BusinessSetup" layout={profile}
				component={BusinessSetupSection}
				options={section(getScreenOptions("Configurar Negocio"))}
			/>

			<RootStack.Screen
				name="ProductForm" layout={split}
				component={ProductForm}
				options={getScreenOptions("Producto")}
			/>

			<RootStack.Screen
				name="ProductPicker" layout={narrow}
				component={ProductPicker}
				options={getScreenOptions("Seleccionar Productos", "modal")}
			/>
			<RootStack.Screen
				name="ModifierGroupPicker" layout={narrow}
				component={ModifierGroupPicker}
				options={getScreenOptions(
					"Seleccionar Grupos de Modificadores",
					"modal",
				)}
			/>
			<RootStack.Screen
				name="CrossSellItemsConfig" layout={narrow}
				component={CrossSellItemsConfig}
				options={getScreenOptions("Configuración de producto", "modal")}
			/>
			<RootStack.Screen
				name="SectionsOrder" layout={narrow}
				component={SectionsOrder}
				options={getScreenOptions("Ordenar secciones", "modal")}
			/>
			<RootStack.Screen
				name="SectionProductsOrder" layout={narrow}
				component={SectionProductsOrder}
				options={getScreenOptions("Ordenar productos", "modal")}
			/>
			<RootStack.Screen
				name="AddItem" layout={narrow}
				component={AddItemScreen}
				options={getScreenOptions("Agregar", "modal")}
			/>
			<RootStack.Screen
				name="LinkedOrder" layout={narrow}
				component={LinkedOrderScreen}
				options={getScreenOptions("Ordenar", "modal")}
			/>

			<RootStack.Screen
				name="ModifierPicker" layout={narrow}
				component={ModifierPicker}
				options={getScreenOptions("Seleccionar Modificadores", "modal")}
			/>

			<RootStack.Screen
				name="ModifierForm" layout={narrow}
				component={ModifierForm}
				options={getScreenOptions("Seleccionar modificador", "modal")}
			/>

			<RootStack.Screen
				name="VariantForm" layout={narrow}
				component={VariantForm}
				options={getScreenOptions("Variante", "modal")}
			/>

			<RootStack.Screen
				name="SectionForm" layout={split}
				component={SectionForm}
				options={getScreenOptions("Formulario de Sección", "modal")}
			/>

			<RootStack.Screen
				name="ModifierGroupForm" layout={split}
				component={ModifierGroupForm}
				options={getScreenOptions(
					"Formulario de Grupo de Modificadores",
					"modal",
				)}
			/>
			<RootStack.Screen
				name="CrossSellAssociation" layout={narrow}
				component={CrossSellAssociation}
				options={getScreenOptions(
					"Formulario de Grupo de Modificadores",
					"modal",
				)}
			/>
			<RootStack.Screen
				name="UserSetup" layout={profile}
				component={UserSetupScreen}
				options={section(getScreenOptions("Editar Perfil", "modal"))}
			/>
			<RootStack.Screen
				name="OrderDetail"
				component={OrderDetailScreen}
				options={getScreenOptions("Pedido")}
			/>
			<RootStack.Screen
				name="Drivers" layout={profile}
				component={DriversScreen}
				options={section(getScreenOptions("Mis repartidores"))}
			/>
			<RootStack.Screen name="Staff" layout={profile} component={StaffScreen} options={section(getScreenOptions("Trabajadores"))} />
			<RootStack.Screen name="StaffAdd" layout={profile} component={StaffAddScreen} options={section(getScreenOptions("Agregar trabajador", "modal"))} />
			<RootStack.Screen name="StaffDetail" layout={profile} component={StaffDetailScreen} options={section(getScreenOptions("Trabajador"))} />
			<RootStack.Screen name="StaffActivity" layout={profile} component={StaffActivityScreen} options={section(getScreenOptions("Actividad del equipo"))} />
			<RootStack.Screen name="MyBusinesses" layout={profile} component={MyBusinessesScreen} options={section(getScreenOptions("Tus negocios"))} />
			<RootStack.Screen name="MyStaff" layout={profile} component={MyStaffScreen} options={section(getScreenOptions("Trabajar en un negocio"))} />
			<RootStack.Screen name="Tone" layout={profile} options={section(getScreenOptions("Tono de avisos"))}>
				{(props) => <ToneScreen {...props} role="business" sounds={TONE_SOUNDS} />}
			</RootStack.Screen>
			<RootStack.Screen
				name="PaymentSettings" layout={profile}
				component={PaymentSettingsScreen}
				options={section(getScreenOptions("Saldo y movimientos"))}
			/>
			<RootStack.Screen
				name="DepositSettings" layout={profile}
				component={DepositSettingsScreen}
				options={section(getScreenOptions("Apartado y anticipos"))}
			/>
			<RootStack.Screen
				name="StampCard" layout={profile}
				component={BusinessStampCardScreen}
				options={section(getScreenOptions("Tarjeta de sellos"))}
			/>
			<RootStack.Screen name="KitchenScreens" layout={profile} component={KitchenScreensScreen} options={section(getScreenOptions("Mesas y comanda"))} />
			<RootStack.Screen name="TableSigns" layout={profile} component={TableSignsScreen} options={section(getScreenOptions("Carteles de mesa"))} />
			<RootStack.Screen name="TableAccount" component={TableAccountScreen} options={getScreenOptions("Mesa")} />
			<RootStack.Screen name="TableMenu" component={TableMenuScreen} options={getScreenOptions("Menú")} />
			<RootStack.Screen name="Kitchen" options={getScreenOptions("Cocina")}>
				{({ navigation }) => <KitchenScreen onExit={() => (navigation.canGoBack() ? navigation.goBack() : navigation.navigate("Tabs"))} />}
			</RootStack.Screen>
			<RootStack.Screen name="Ads" layout={profile} component={AdsScreen} options={section(getScreenOptions("Anuncios"))} />
			<RootStack.Screen name="AdNew" layout={profile} component={AdBannerFormScreen} options={section(getScreenOptions("Nuevo anuncio"))} />
			<RootStack.Screen name="AdCampaign" layout={profile} component={AdCampaignScreen} options={section(getScreenOptions("Destacar mi negocio"))} />
			<RootStack.Screen name="AdSaldo" layout={profile} component={AdSaldoScreen} options={section(getScreenOptions("Saldo para anuncios"))} />
			<RootStack.Screen
				name="DriverSettings" layout={profile}
				component={DriverSettingsScreen}
				options={section(getScreenOptions("Repartidor"))}
			/>
			<RootStack.Screen
				name="DriverAdd" layout={profile}
				component={DriverAddScreen}
				options={section(getScreenOptions("Agregar repartidor", "modal"))}
			/>
			<RootStack.Screen
				name="Legal" layout={profile}
				component={LegalScreen}
				options={section(getScreenOptions("Legal"))}
			/>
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
			<RootStack.Screen
				name="Reviews" layout={narrow}
				component={ReviewsScreen}
				options={getScreenOptions("Calificaciones")}
			/>
			<RootStack.Screen
				name="BusinessSchedule" layout={profile}
				component={BusinessScheduleSection}
				options={section(getScreenOptions("Editar Perfil", "modal"))}
			/>
			<RootStack.Screen name="BusinessCoverage" layout={profile} component={BusinessCoverageSection} options={section(getScreenOptions("Zonas que atiendes"))} />
			<RootStack.Screen name="Cards" layout={profile} component={CardsScreen} options={section(getScreenOptions("Tarjetas y cuenta bancaria"))} />
			<RootStack.Screen name="Addresses" layout={profile} component={AddressesScreen} options={section(getScreenOptions("Direcciones"))} />
			<RootStack.Screen name="AddressForm" layout={profile} component={AddressFormScreen} options={section(getScreenOptions("Dirección"))} />
		</RootStack.Navigator>
	);
};
