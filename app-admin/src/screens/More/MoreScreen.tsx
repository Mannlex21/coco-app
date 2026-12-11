import React from "react";
import { Pressable, StyleSheet, Switch, View } from "react-native";
import { useNavigation } from "@react-navigation/native";
import { Ionicons } from "@expo/vector-icons";
import { Text } from "@coco/shared/components/Typography";
import { ProfileHeader } from "@coco/shared/components/profile/ProfileHeader";
import { BorderRadius, FontSize, FontWeight, Spacing } from "@coco/shared/config/theme";
import { APP_VERSION_LABEL } from "@coco/shared/config/version";
import { useAppStore } from "@coco/shared/hooks/useAppStore";
import { useTheme } from "@coco/shared/hooks/useTheme";
import { useHasPassword } from "@coco/shared/hooks/useHasPassword";
import { useDialog, useSupabaseContext } from "@coco/shared/providers";
import { Body, Card, Row, SectionTitle } from "@/components/ui";
import { useTabBarClearance } from "@coco/shared/hooks/useTabBarClearance";

type IconName = React.ComponentProps<typeof Ionicons>["name"];

export const MoreScreen = () => {
	const tabBarSpace = useTabBarClearance();
	const navigation = useNavigation<any>();
	const { colors, isDark, toggleTheme } = useTheme();
	const supabase = useSupabaseContext();
	const { showDialog } = useDialog();
	const setUser = useAppStore((s) => s.setUser);
	const hasPassword = useHasPassword();

	const icon = (name: IconName) => <Ionicons name={name} size={22} color={colors.textSecondaryLight} />;

	const logout = () =>
		showDialog({
			title: "Cerrar sesión",
			message: "¿Seguro que quieres salir de tu cuenta?",
			intent: "error",
			type: "options",
			onConfirm: () => {
				supabase.auth
					.signOut()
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
			<Body bottomSpace={tabBarSpace}>
				<SectionTitle>Operación</SectionTitle>
				<Card style={styles.flush}>
					<Row title="Pedidos" subtitle="Consulta todos los pedidos de la plataforma" leading={icon("receipt-outline")} onPress={() => navigation.navigate("Orders")} />
					<Row last title="Ingresos" subtitle="Cuotas de negocios y citas por periodo" leading={icon("wallet-outline")} onPress={() => navigation.navigate("Revenue")} />
				</Card>

				<SectionTitle>Configuración</SectionTitle>
				<Card style={styles.flush}>
					<Row title="Ajustes de la plataforma" subtitle="Tarifas mínimas, comisiones, plazos y límites" leading={icon("options-outline")} onPress={() => navigation.navigate("Settings")} />
					<Row title="Tarifas entre zonas" subtitle="Recargo de envío entre municipios y localidades" leading={icon("map-outline")} onPress={() => navigation.navigate("MunicipalityFees")} />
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
							<Switch
								value={isDark}
								onValueChange={toggleTheme}
								trackColor={{ false: colors.borderLight, true: colors.adminBg }}
								thumbColor={colors.textOnPrimary}
							/>
						}
					/>
				</Card>

				<Pressable
					onPress={logout}
					style={[styles.logout, { backgroundColor: colors.errorLight, borderColor: colors.error }]}
				>
					<Ionicons name="log-out-outline" size={22} color={colors.error} />
					<Text style={[styles.logoutText, { color: colors.error }]}>Cerrar sesión</Text>
				</Pressable>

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
	logout: {
		flexDirection: "row",
		alignItems: "center",
		justifyContent: "center",
		gap: Spacing.sm,
		borderWidth: StyleSheet.hairlineWidth,
		borderRadius: BorderRadius.md,
		paddingVertical: Spacing.md,
	},
	logoutText: { fontSize: FontSize.md, fontWeight: FontWeight.bold },
	version: { textAlign: "center", fontSize: FontSize.xs, fontWeight: FontWeight.medium },
});
