import { BusinessImage } from "@coco/shared/components/BusinessImage";
import { useState } from "react";
import {
	View,
	StyleSheet,
	ScrollView,
	TouchableOpacity,
	ActivityIndicator,
} from "react-native";
import { Text } from "@coco/shared/components/Typography";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useTheme } from "@coco/shared/hooks/useTheme";
import { useDialog } from "@coco/shared/providers";
import {
	BorderRadius,
	FontSize,
	FontWeight,
	Spacing,
} from "@coco/shared/config/theme";
import { EmptyState, ScreenHeader } from "@coco/shared/components";
import { formatSchedule } from "@coco/shared/utils/weeklySchedule";
import { useDriverActions } from "@/hooks/useDriverActions";
import {
	isActive,
	useDriverStore,
	type DriverLink,
} from "@/hooks/useDriverStore";

export const BusinessesScreen = ({ navigation }: any) => {
	const { colors } = useTheme();
	const insets = useSafeAreaInsets();
	const { showDialog } = useDialog();
	const links = useDriverStore((state) => state.links);
	const loaded = useDriverStore((state) => state.loaded);
	const { respondInvitation, leaveBusiness } = useDriverActions();
	const [busyId, setBusyId] = useState<string | null>(null);

	const invitations = links.filter((l) => l.status === "pending");
	const active = links.filter((l) => l.status === "active");

	const run = async (link: DriverLink, action: () => Promise<void>) => {
		setBusyId(link.id);
		try {
			await action();
		} catch (error: any) {
			showDialog({
				title: "No se pudo completar",
				message: error?.message ?? "Inténtalo de nuevo.",
				intent: "error",
			});
		} finally {
			setBusyId(null);
		}
	};

	const handleLeave = (link: DriverLink) => {
		// Con un pedido de ese negocio en curso no se puede salir.
		const inProgress = useDriverStore
			.getState()
			.orders.some((o) => isActive(o) && o.businessId === link.businessId);
		if (inProgress) {
			return showDialog({
				title: "Tienes un pedido en curso",
				message: `Termina o suelta el pedido de ${link.businessName} antes de salirte.`,
				intent: "warning",
			});
		}
		showDialog({
			title: "Salirte del negocio",
			message: `Dejarás de recibir pedidos de ${link.businessName}. Para volver, el dueño tendrá que invitarte otra vez.`,
			type: "options",
			intent: "error",
			onConfirm: () => {
				run(link, () => leaveBusiness(link.id));
			},
		});
	};

	const sectionTitle = (title: string) => (
		<Text style={[styles.sectionTitle, { color: colors.textSecondaryLight }]}>
			{title}
		</Text>
	);

	return (
		<View style={{ flex: 1, backgroundColor: colors.backgroundLight }}>
			<ScreenHeader
				title="Mis negocios"
				onBack={() => navigation.goBack()}
				fontSizeTitle={FontSize.xl}
			/>
			<ScrollView
				contentContainerStyle={[
					styles.content,
					{ paddingBottom: insets.bottom + Spacing.xl },
				]}
			>
				{!loaded && <ActivityIndicator color={colors.driverBg} />}

				{loaded && links.length === 0 && (
					<EmptyState
						isFiltering={false}
						colors={colors}
						title="Aún no trabajas con ningún negocio"
						description="Genera tu código en Perfil → Mi código y dáselo al dueño. Mientras tanto puedes tomar ofertas como repartidor independiente."
					/>
				)}

				{invitations.length > 0 && (
					<>
						{sectionTitle("Invitaciones")}
						{invitations.map((link) => (
							<View
								key={link.id}
								style={[
									styles.card,
									{
										backgroundColor: colors.surfaceLight,
										borderColor: colors.driverBg,
									},
								]}
							>
<View style={styles.nameRow}>
	<BusinessImage kind="logo" uri={link.businessLogoUrl} style={styles.logo} />
	<Text style={[styles.name, { color: colors.textPrimaryLight }]} numberOfLines={1}>
		{link.businessName}
	</Text>
</View>
								{link.businessAddress ? (
									<Text
										style={{
											color: colors.textSecondaryLight,
											fontSize: FontSize.sm,
										}}
									>
										{link.businessAddress}
									</Text>
								) : null}
								<Text
									style={{
										color: colors.textSecondaryLight,
										fontSize: FontSize.sm,
									}}
								>
									Quiere agregarte como su repartidor.
								</Text>
								<View style={styles.actions}>
									<TouchableOpacity
										style={[
											styles.button,
											{ borderColor: colors.error },
										]}
										disabled={busyId === link.id}
										onPress={() =>
											run(link, () =>
												respondInvitation(link.id, false),
											)
										}
									>
										<Text
											style={{
												color: colors.error,
												fontWeight: FontWeight.semibold,
											}}
										>
											Rechazar
										</Text>
									</TouchableOpacity>
									<TouchableOpacity
										style={[
											styles.button,
											{
												backgroundColor: colors.driverBg,
												borderColor: colors.driverBg,
											},
										]}
										disabled={busyId === link.id}
										onPress={() =>
											run(link, () =>
												respondInvitation(link.id, true),
											)
										}
									>
										{busyId === link.id ? (
											<ActivityIndicator color={colors.textOnPrimary} />
										) : (
											<Text
												style={{
													color: colors.textOnPrimary,
													fontWeight: FontWeight.bold,
												}}
											>
												Aceptar
											</Text>
										)}
									</TouchableOpacity>
								</View>
							</View>
						))}
					</>
				)}

				{active.length > 0 && (
					<>
						{sectionTitle("Tus negocios")}
						{active.map((link) => (
							<View
								key={link.id}
								style={[
									styles.card,
									{
										backgroundColor: colors.surfaceLight,
										borderColor: colors.borderLight,
									},
								]}
							>
<View style={styles.nameRow}>
	<BusinessImage kind="logo" uri={link.businessLogoUrl} style={styles.logo} />
	<Text style={[styles.name, { color: colors.textPrimaryLight }]} numberOfLines={1}>
		{link.businessName}
	</Text>
</View>
								<Text
									style={{
										color: link.paused
											? colors.warning
											: colors.textSecondaryLight,
										fontSize: FontSize.sm,
									}}
								>
									{link.paused
										? "Pausado por el negocio: no recibes pedidos"
										: formatSchedule(link.schedule)}
								</Text>
								<Text
									style={{
										color: colors.textSecondaryLight,
										fontSize: FontSize.sm,
									}}
								>
									Hasta {link.maxActiveOrders}{" "}
									{link.maxActiveOrders === 1
										? "pedido a la vez"
										: "pedidos a la vez"}{" "}
									en tu turno
								</Text>
								<TouchableOpacity
									style={styles.leave}
									disabled={busyId === link.id}
									onPress={() => handleLeave(link)}
								>
									<Text
										style={{
											color: colors.error,
											fontWeight: FontWeight.semibold,
										}}
									>
										Salirme de este negocio
									</Text>
								</TouchableOpacity>
							</View>
						))}
					</>
				)}
			</ScrollView>
		</View>
	);
};

const styles = StyleSheet.create({
	content: { padding: Spacing.md, gap: Spacing.md },
	sectionTitle: {
		fontSize: FontSize.sm,
		fontWeight: FontWeight.bold,
		textTransform: "uppercase",
	},
	card: {
		borderRadius: BorderRadius.lg,
		borderWidth: 1,
		padding: Spacing.md,
		gap: 4,
	},
	name: { flex: 1, fontSize: FontSize.lg, fontWeight: FontWeight.bold },
	nameRow: { flexDirection: "row", alignItems: "center", gap: Spacing.sm },
	logo: { width: 40, height: 40, borderRadius: BorderRadius.md },
	actions: { flexDirection: "row", gap: Spacing.sm, marginTop: Spacing.sm },
	button: {
		flex: 1,
		alignItems: "center",
		justifyContent: "center",
		borderWidth: 1,
		borderRadius: BorderRadius.md,
		paddingVertical: Spacing.sm + 2,
	},
	leave: { alignSelf: "flex-start", paddingTop: Spacing.sm },
});
