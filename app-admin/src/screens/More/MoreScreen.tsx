import { AppSwitch } from "@coco/shared/components/AppSwitch";
import React from "react";
import { StyleSheet, View  } from "react-native";
import { useNavigation } from "@react-navigation/native";
import { Ionicons } from "@expo/vector-icons";
import { Text } from "@coco/shared/components/Typography";
import { MenuCard, MenuRow } from "@coco/shared/components/MenuKit";
import { BiometricRow } from "@coco/shared/components/profile/BiometricRow";
import { ProfileHeader } from "@coco/shared/components/profile/ProfileHeader";
import { FontSize, FontWeight } from "@coco/shared/config/theme";
import { APP_VERSION_LABEL } from "@coco/shared/config/version";
import { useAppStore } from "@coco/shared/hooks/useAppStore";
import { useTheme } from "@coco/shared/hooks/useTheme";
import { useHasPassword } from "@coco/shared/hooks/useHasPassword";
import { useDialog, useSupabaseContext } from "@coco/shared/providers";
import { unregisterPushToken } from "@coco/shared/hooks/usePushNotifications";
import { Body, Card, Row, SectionTitle } from "@/components/ui";
import { useMenuScroll } from "@coco/shared/components/profile/ProfileShell";
import { useTabBarClearance } from "@coco/shared/hooks/useTabBarClearance";
import { useProfileRefresh } from "@coco/shared/hooks/useProfileRefresh";
import { signOutKeepingBiometric } from "@coco/shared/hooks/useBiometricLock";

type IconName = React.ComponentProps<typeof Ionicons>["name"];

export const MoreScreen = () => {
	const tabBarSpace = useTabBarClearance();
	const menuScroll = useMenuScroll();
	const navigation = useNavigation<any>();
	const { colors, isDark, toggleTheme } = useTheme();
	const supabase = useSupabaseContext();
	const { showDialog } = useDialog();
	const setUser = useAppStore((s) => s.setUser);
	const hasPassword = useHasPassword();
	const { refreshing, onRefresh } = useProfileRefresh();

	const icon = (name: IconName) => <Ionicons name={name} size={22} color={colors.textSecondaryLight} />;

	const logout = () =>
		showDialog({
			title: "Cerrar sesión",
			message: "¿Seguro que quieres salir de tu cuenta?",
			intent: "error",
			type: "options",
			onConfirm: () => {
				// El token se borra antes de salir: la base necesita la sesión para permitirlo.
				unregisterPushToken(supabase)
					.then(() => signOutKeepingBiometric(supabase))
					.then(({ error }) => {
						if (error) throw error;
						setUser(null);
					})
					.catch(() =>
						showDialog({ title: "Error", message: "No se pudo cerrar sesión.", intent: "error" }),
					);
			},
		});

	return (
		<View style={[styles.flex, { backgroundColor: colors.backgroundLight }]}>
			<ProfileHeader badge={{ label: "Administrador", icon: "shield-checkmark", color: "success" }} />
			<Body refreshing={refreshing} onRefresh={onRefresh} bottomSpace={tabBarSpace} scroll={menuScroll}>
				<SectionTitle>Operación</SectionTitle>
				<Card style={styles.flush}>
					<Row title="Pedidos" subtitle="Consulta todos los pedidos de la plataforma" leading={icon("receipt-outline")} onPress={() => navigation.navigate("Orders")} />
					<Row title="Ingresos" subtitle="Cuotas de negocios y citas por periodo" leading={icon("wallet-outline")} onPress={() => navigation.navigate("Revenue")} />
					<Row title="Ganancias de repartidores" subtitle="Cuánto lleva cada uno en el mes" leading={icon("bicycle-outline")} onPress={() => navigation.navigate("DriverEarnings")} />
					<Row title="Pagos con tarjeta" subtitle="Cobros, comisión de Mercado Pago y reparto" leading={icon("card-outline")} onPress={() => navigation.navigate("CardPayments")} />
					<Row title="Cobranza" subtitle="Comprobantes de pago y cuenta donde te depositan" leading={icon("cash-outline")} onPress={() => navigation.navigate("Billing")} />
					<Row title="Anuncios por revisar" subtitle="Banners que los negocios quieren poner en el Inicio" leading={icon("megaphone-outline")} onPress={() => navigation.navigate("AdReview")} />
					<Row title="Enviar avisos" subtitle="Notificaciones push a todos, por rol o a un usuario" leading={icon("notifications-outline")} onPress={() => navigation.navigate("Push")} />
					<Row last title="Prospectos" subtitle="Lugares que visitaste y cómo te fue" leading={icon("location-outline")} onPress={() => navigation.navigate("Prospects")} />
				</Card>

				<SectionTitle>Configuración</SectionTitle>
				<Card style={styles.flush}>
					<Row title="Mis avisos" subtitle="Qué notificaciones te llegan" leading={icon("notifications-circle-outline")} onPress={() => navigation.navigate("Notices")} />
					<Row title="Ajustes de la plataforma" subtitle="Tarifas mínimas, comisiones, plazos y límites" leading={icon("options-outline")} onPress={() => navigation.navigate("Settings")} />
					<Row title="Apertura y promociones" subtitle="Fecha de apertura y descuentos en la comisión" leading={icon("pricetag-outline")} onPress={() => navigation.navigate("Promotions")} />
					<Row title="Tarifas entre zonas" subtitle="Envío, tiempo de entrega y gracia por pareja de zonas" leading={icon("map-outline")} onPress={() => navigation.navigate("MunicipalityFees")} />
					<Row title="Aviso de zona lejana" subtitle="Desde cuántos km avisar en cada zona" leading={icon("warning-outline")} onPress={() => navigation.navigate("ZoneWarnings")} />
					<Row last title="Catálogos" subtitle="Giros de negocio, grupos y vehículos" leading={icon("list-outline")} onPress={() => navigation.navigate("Catalogs")} />
				</Card>

				<SectionTitle>Cuenta</SectionTitle>
				<Card style={styles.flush}>
					<Row title="Registro de actividad" subtitle="Quién cambió qué y cuándo" leading={icon("time-outline")} onPress={() => navigation.navigate("Audit")} />
					{hasPassword && <Row title="Cambiar contraseña" leading={icon("key-outline")} onPress={() => navigation.navigate("ChangePassword")} />}
					<Row
						last
						title="Modo oscuro"
						leading={icon(isDark ? "moon" : "sunny")}
						right={
							<AppSwitch
								value={isDark}
								onValueChange={toggleTheme}
							/>
						}
					/>
				</Card>

				<MenuCard>
					<BiometricRow />
					<MenuRow
						title="Cerrar sesión"
						titleColor={colors.error}
						leading={<Ionicons name="log-out-outline" size={22} color={colors.error} />}
						onPress={logout}
						last
					/>
				</MenuCard>

				<Text style={[styles.version, { color: colors.textSecondaryLight }]}>
					{APP_VERSION_LABEL}
				</Text>
			</Body>
		</View>
	);
};

const styles = StyleSheet.create({
	flex: { flex: 1 },
	flush: { paddingVertical: 0, gap: 0 },
	version: { textAlign: "center", fontSize: FontSize.xs, fontWeight: FontWeight.medium },
});
