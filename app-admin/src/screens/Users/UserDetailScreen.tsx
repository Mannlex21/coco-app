import React from "react";
import { Linking, StyleSheet, View } from "react-native";
import { Text } from "@coco/shared/components/Typography";
import { FontSize, FontWeight, Spacing } from "@coco/shared/config/theme";
import { useAppStore } from "@coco/shared/hooks/useAppStore";
import { useTheme } from "@coco/shared/hooks/useTheme";
import { getUser, setUserStatus } from "@/api/admin";
import { useAdminData } from "@/hooks/useAdminData";
import { useRunAction } from "@/hooks/useRunAction";
import { ActionBar, ActionButton, Avatar, Badge, Body, Card, ErrorState, InfoLine, Loading, SectionTitle, StackScreen } from "@/components/ui";
import { fmtDate } from "@/utils/format";
import { USER_ROLE, USER_STATUS } from "@/utils/labels";

export const UserDetailScreen = ({ navigation, route }: any) => {
	const id: string = route.params.id;
	const { colors } = useTheme();
	const me = useAppStore((s) => s.user?.id);
	const { busy, confirm } = useRunAction();
	const { data: u, loading, error, reload } = useAdminData(() => getUser(id), [id]);

	const toggle = () => {
		if (!u) return;
		const suspend = u.status !== "suspended";
		confirm({
			title: suspend ? "Suspender cuenta" : "Reactivar cuenta",
			message: suspend
				? `${u.name ?? "La cuenta"} no podrá usar la app y se le avisará. Un repartidor se desconecta.`
				: `${u.name ?? "La cuenta"} podrá volver a usar la app.`,
			intent: suspend ? "error" : "primary",
			confirmText: suspend ? "Suspender" : "Reactivar",
			action: () => setUserStatus(id, suspend ? "suspended" : "active"),
			onDone: reload,
		});
	};

	return (
		<StackScreen title="Cuenta" onBack={navigation.goBack}>
			{loading ? (
				<Loading />
			) : error || !u ? (
				<ErrorState message={error ?? ""} onRetry={reload} />
			) : (
				<Body>
					<View style={styles.head}>
						<Avatar name={u.name ?? u.email} uri={u.avatar_url} size={64} />
						<View style={styles.headText}>
							<Text style={[styles.name, { color: colors.textPrimaryLight }]}>{u.name || "Sin nombre"}</Text>
							<Text style={[styles.sub, { color: colors.textSecondaryLight }]}>{USER_ROLE[u.role] ?? u.role}</Text>
							<Badge label={USER_STATUS[u.status]?.label ?? u.status} tone={USER_STATUS[u.status]?.tone} />
						</View>
					</View>

					<SectionTitle>Datos</SectionTitle>
					<Card>
						<InfoLine label="Correo" value={u.email ?? "—"} />
						<InfoLine label="Teléfono" value={u.phone || "—"} />
						<InfoLine label="Registrado" value={fmtDate(u.created_at)} />
						{u.role === "driver" && (
							<>
								<InfoLine label="Conexión" value={u.is_online ? "En línea" : "Fuera de línea"} />
								<InfoLine label="Entregas" value={String(u.orders_count)} />
							</>
						)}
						{u.role === "client" && <InfoLine label="Pedidos" value={String(u.orders_count)} />}
						{!!u.phone && (
							<ActionBar>
								<ActionButton label="Llamar" icon="call-outline" onPress={() => Linking.openURL(`tel:${u.phone}`).catch(() => {})} />
								<ActionButton label="WhatsApp" icon="logo-whatsapp" onPress={() => Linking.openURL(`https://wa.me/52${(u.phone ?? "").replace(/\D/g, "").slice(-10)}`).catch(() => {})} />
							</ActionBar>
						)}
					</Card>

					{u.id !== me && u.role !== "admin" && (
						<>
							<SectionTitle>Acceso</SectionTitle>
							<Card>
								<Text style={[styles.sub, { color: colors.textSecondaryLight }]}>
									{u.status === "suspended"
										? "La cuenta está bloqueada: ve una pantalla de cuenta suspendida y no puede operar."
										: "Suspender bloquea la app de esta cuenta. Se le envía un aviso."}
								</Text>
								<ActionBar>
									<ActionButton
										label={u.status === "suspended" ? "Reactivar cuenta" : "Suspender cuenta"}
										icon={u.status === "suspended" ? "play-circle-outline" : "ban-outline"}
										tone={u.status === "suspended" ? "success" : "error"}
										filled={u.status === "suspended"}
										disabled={busy}
										onPress={toggle}
									/>
								</ActionBar>
							</Card>
						</>
					)}
				</Body>
			)}
		</StackScreen>
	);
};

const styles = StyleSheet.create({
	head: { flexDirection: "row", alignItems: "center", gap: Spacing.md },
	headText: { flex: 1, gap: 4 },
	name: { fontSize: FontSize.xxl, fontWeight: FontWeight.black },
	sub: { fontSize: FontSize.md },
});
