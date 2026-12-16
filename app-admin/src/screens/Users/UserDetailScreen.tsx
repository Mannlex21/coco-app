import React, { useState } from "react";
import { Linking, StyleSheet, View } from "react-native";
import { Text } from "@coco/shared/components/Typography";
import { FontSize, FontWeight, Spacing } from "@coco/shared/config/theme";
import { useAppStore } from "@coco/shared/hooks/useAppStore";
import { useTheme } from "@coco/shared/hooks/useTheme";
import { getUser, getUserRoles, reviewDriver, setUserStatus, type AccountRole } from "@/api/admin";
import { useAdminData } from "@/hooks/useAdminData";
import { useRunAction } from "@/hooks/useRunAction";
import { ActionBar, ActionButton, Avatar, Badge, Body, Card, ErrorState, InfoLine, Loading, SectionTitle, StackScreen } from "@/components/ui";
import { fmtDate } from "@/utils/format";
import { PromotionModal } from "@/components/PromotionModal";
import { USER_ROLE, USER_STATUS } from "@/utils/labels";

export const UserDetailScreen = ({ navigation, route }: any) => {
	const id: string = route.params.id;
	const { colors } = useTheme();
	const me = useAppStore((s) => s.user?.id);
	const { busy, confirm } = useRunAction();
	const [promoting, setPromoting] = useState(false);
	const { data: u, loading, error, reload } = useAdminData(() => getUser(id), [id]);
	const { data: roles, reload: reloadRoles } = useAdminData(() => getUserRoles(id), [id]);

	const roleList = roles?.map((r) => r.role) ?? [];
	const isDriver = roleList.includes("driver") || u?.role === "driver";
	const isClient = roleList.includes("client") || u?.role === "client";
	const driverApproval = roles?.find((r) => r.role === "driver")?.approval ?? null;

	const reviewAsDriver = (approve: boolean) => {
		if (!u) return;
		confirm({
			title: approve ? "Aprobar repartidor" : "Rechazar repartidor",
			message: approve
				? `${u.name ?? "La cuenta"} podrá ponerse En línea y recibir pedidos. Se le avisará.`
				: `${u.name ?? "La cuenta"} no podrá ponerse En línea como repartidor. Se le avisará.`,
			intent: approve ? "primary" : "error",
			confirmText: approve ? "Aprobar" : "Rechazar",
			action: () => reviewDriver(id, approve),
			onDone: reloadRoles,
		});
	};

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

	// Suspensión específica: solo ese rol pierde el acceso; en las demás apps la cuenta sigue igual.
	const toggleRole = (r: AccountRole) => {
		if (!u) return;
		const suspend = r.status !== "suspended";
		const app = USER_ROLE[r.role].toLowerCase();
		confirm({
			title: suspend ? `Suspender como ${app}` : `Reactivar como ${app}`,
			message: suspend
				? `${u.name ?? "La cuenta"} no podrá usar la app de ${app}; en sus otras apps seguirá igual. Se le avisará.`
				: `${u.name ?? "La cuenta"} podrá volver a usar la app de ${app}.`,
			intent: suspend ? "error" : "primary",
			confirmText: suspend ? "Suspender" : "Reactivar",
			action: () => setUserStatus(id, suspend ? "suspended" : "active", r.role),
			onDone: () => {
				reload();
				reloadRoles();
			},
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
							<Text style={[styles.sub, { color: colors.textSecondaryLight }]}>{(roleList.length ? roleList : [u.role]).map((r) => USER_ROLE[r] ?? r).join(" · ")}</Text>
							<Badge label={USER_STATUS[u.status]?.label ?? u.status} tone={USER_STATUS[u.status]?.tone} />
						</View>
					</View>

					<SectionTitle>Datos</SectionTitle>
					<Card>
						<InfoLine label="Correo" value={u.email ?? "—"} />
						<InfoLine label="Teléfono" value={u.phone || "—"} />
						<InfoLine label="Registrado" value={fmtDate(u.created_at)} />
						{isDriver && (
							<>
								<InfoLine label="Conexión" value={u.is_online ? "En línea" : "Fuera de línea"} />
								{!!driverApproval && (
									<InfoLine
										label="Repartidor"
										value={driverApproval === "approved" ? "Aprobado" : driverApproval === "pending" ? "Por revisar" : "Rechazado"}
									/>
								)}
							</>
						)}
						{(isDriver || isClient) && (
							<InfoLine
								label={isDriver && isClient ? "Entregas y pedidos" : isDriver ? "Entregas" : "Pedidos"}
								value={String(u.orders_count)}
							/>
						)}
						{isDriver && !!driverApproval && driverApproval !== "approved" && (
							<ActionBar>
								<ActionButton label="Aprobar repartidor" icon="checkmark" tone="success" filled disabled={busy} onPress={() => reviewAsDriver(true)} />
								{driverApproval === "pending" && <ActionButton label="Rechazar" icon="close" tone="error" disabled={busy} onPress={() => reviewAsDriver(false)} />}
							</ActionBar>
						)}
						{isDriver && driverApproval === "approved" && (
							<ActionBar>
								<ActionButton label="Dar promoción" icon="pricetag-outline" disabled={busy} onPress={() => setPromoting(true)} />
							</ActionBar>
						)}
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
										? "Suspensión global: la cuenta no puede entrar a ninguna app."
										: "Suspensión global: bloquea todas las apps de la cuenta. Se le envía un aviso."}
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

							{!!roles && roles.length > 0 && (
								<>
									<SectionTitle>Acceso por app</SectionTitle>
									<Card>
										<Text style={[styles.sub, { color: colors.textSecondaryLight }]}>
											Suspender un rol bloquea solo esa app; las demás siguen activas.
										</Text>
										{roles.map((r) => (
											<View key={r.role} style={styles.roleRow}>
												<View style={styles.headText}>
													<Text style={[styles.roleName, { color: colors.textPrimaryLight }]}>{USER_ROLE[r.role]}</Text>
													<Badge label={USER_STATUS[r.status].label} tone={USER_STATUS[r.status].tone} />
												</View>
												<ActionButton
													label={r.status === "suspended" ? "Reactivar" : "Suspender"}
													icon={r.status === "suspended" ? "play-circle-outline" : "ban-outline"}
													tone={r.status === "suspended" ? "success" : "error"}
													disabled={busy || u.status === "suspended"}
													onPress={() => toggleRole(r)}
												/>
											</View>
										))}
									</Card>
								</>
							)}
						</>
					)}
				</Body>
			)}
			<PromotionModal visible={promoting} target={{ driverId: id, name: u?.name ?? "este repartidor" }} onClose={() => setPromoting(false)} />
		</StackScreen>
	);
};

const styles = StyleSheet.create({
	head: { flexDirection: "row", alignItems: "center", gap: Spacing.md },
	headText: { flex: 1, gap: 4 },
	name: { fontSize: FontSize.xxl, fontWeight: FontWeight.black },
	sub: { fontSize: FontSize.md },
	roleRow: { flexDirection: "row", alignItems: "center", gap: Spacing.md },
	roleName: { fontSize: FontSize.md, fontWeight: FontWeight.bold },
});
