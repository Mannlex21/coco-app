// La pestaña «Mesas»: el salón, quién atiende cada mesa y en qué va (diseno/comanda/13-mesas).
import { useState } from "react";
import { ActivityIndicator, ScrollView, StyleSheet, TouchableOpacity, useWindowDimensions, View } from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { useIsFocused } from "@react-navigation/native";
import { Chip } from "@coco/shared/components/Chip";
import { Text } from "@coco/shared/components/Typography";
import { useTabBarClearance } from "@coco/shared/hooks/useTabBarClearance";
import { BorderRadius, FontSize, FontWeight, Spacing } from "@coco/shared/config/theme";
import { useAppStore } from "@coco/shared/hooks/useAppStore";
import { useIsWide } from "@coco/shared/hooks/useIsTablet";
import { useTheme } from "@coco/shared/hooks/useTheme";
import { useDialog, useSupabaseContext } from "@coco/shared/providers";
import { call } from "@coco/shared/tables/api";
import { money, TABLE_LABELS, tableState, type FloorAccount, type TableState } from "@coco/shared/tables/logic";
import { friendlyMessage } from "@coco/shared/utils/friendlyError";
import { useOpenKitchen } from "@/screens/Kitchen/useOpenKitchen";
import { useRotation } from "@/hooks/useRotation";
import { AccountView } from "./AccountView";
import { OpenTableSheet } from "./sheets";
import { useFloor, useTableCount } from "./store";
import { PANEL_WIDTH } from "./TableScreens";

const CARD = 160;

const since = (iso: string) => {
	const minutes = Math.max(0, Math.floor((Date.now() - Date.parse(iso)) / 60000));
	return minutes < 60 ? `${minutes} min` : `${Math.floor(minutes / 60)} h ${minutes % 60} min`;
};

export const TablesScreen = ({ navigation }: any) => {
	const { colors } = useTheme();
	const supabase = useSupabaseContext();
	const business = useAppStore((s) => s.activeBusiness);
	const { showDialog } = useDialog();
	const focused = useIsFocused();
	const wide = useIsWide();
	const { width } = useWindowDimensions();
	const clearance = useTabBarClearance();
	const openKitchen = useOpenKitchen(navigation);
	useRotation(focused);
	const { data: floor, error, reload } = useFloor(focused);
	const [mine, setMine] = useState<boolean | null>(null);
	const [opening, setOpening] = useState<number | null>(null);
	const [selected, setSelected] = useState<string | null>(null);
	const [busy, setBusy] = useState(false);

	// El dueño ve todas de inicio; quien atiende, las suyas si ya tiene alguna.
	const myAccounts = floor?.accounts.filter((a) => a.waiter_id === floor.me) ?? [];
	const onlyMine = mine ?? (!!floor && !floor.is_owner && myAccounts.length > 0);
	const byNumber = new Map(floor?.accounts.map((a) => [a.number, a]));
	const numbers = Array.from({ length: floor?.count ?? 0 }, (_, i) => i + 1).filter(
		(n) => !onlyMine || !byNumber.get(n) || byNumber.get(n)!.waiter_id === floor!.me,
	);
	const columns = Math.max(2, Math.floor((width - (wide ? PANEL_WIDTH : 0)) / CARD));
	const current = floor?.accounts.find((a) => a.id === selected);

	if (floor && business && useTableCount.getState().counts[business.id] !== floor.count) {
		useTableCount.getState().set(business.id, floor.count);
	}

	const openAccount = (account: FloorAccount) => {
		if (wide) return setSelected(account.id);
		navigation.navigate("TableAccount", { accountId: account.id, number: account.number });
	};

	const open = async (people: number, waiter: string) => {
		setBusy(true);
		try {
			const accountId = await call<string>(supabase, "table_open", { p_business: business!.id, p_number: opening, p_people: people, p_waiter: waiter });
			const number = opening;
			setOpening(null);
			setSelected(accountId);
			void reload();
			if (waiter === floor?.me) navigation.navigate("TableMenu", { accountId, number });
		} catch (e) {
			setOpening(null);
			showDialog({ title: "No se pudo abrir", message: friendlyMessage(e instanceof Error ? e.message : "", "Inténtalo de nuevo."), intent: "error" });
			void reload();
		} finally {
			setBusy(false);
		}
	};

	const tones: Record<TableState, { bg: string; fg: string }> = {
		free: { bg: colors.surfaceLight, fg: colors.textSecondaryLight },
		busy: { bg: colors.inputBg, fg: colors.textPrimaryLight },
		kitchen: { bg: colors.infoLight, fg: colors.info },
		ready: { bg: colors.successLight, fg: colors.success },
		confirm: { bg: colors.warningLight, fg: colors.warning },
		bill: { bg: colors.warningLight, fg: colors.warning },
	};
	const strong = { color: colors.textPrimaryLight };
	const muted = { color: colors.textSecondaryLight };
	// Avisos de lo que me toca: comida lista o pedidos del QR por confirmar.
	const alerts = (floor?.accounts ?? []).filter(
		(a) => (a.ready && a.waiter_id === floor!.me) || (a.pending_client && (!a.waiter_id || a.waiter_id === floor!.me)),
	);

	return (
		<View style={[styles.flex, { backgroundColor: colors.backgroundLight }]}>
			<View style={[styles.header, { backgroundColor: colors.surfaceLight, borderColor: colors.borderLight }]}>
				<View style={styles.flex}>
					<Text style={[styles.label, muted]} numberOfLines={1}>{business?.name}</Text>
					<Text style={[styles.title, strong]}>Mesas</Text>
				</View>
				<Chip label="Cocina" icon="restaurant-outline" onPress={openKitchen} />
			</View>
			<View style={[styles.flex, styles.row]}>
				<ScrollView style={styles.flex} contentContainerStyle={[styles.content, { paddingBottom: clearance }]}>
					{alerts.map((a) => (
						<TouchableOpacity
							key={a.id}
							style={[styles.banner, { backgroundColor: a.pending_client ? colors.warningLight : colors.successLight }]}
							onPress={() => openAccount(a)}
							accessibilityRole="button"
						>
							<Ionicons name="notifications" size={20} color={a.pending_client ? colors.warning : colors.success} />
							<Text style={[styles.flex, styles.bold, strong]}>
								Mesa {a.number}: {a.pending_client ? "pedido por confirmar" : "comanda lista"}
							</Text>
							<Ionicons name="chevron-forward" size={18} color={colors.textSecondaryLight} />
						</TouchableOpacity>
					))}
					{!floor ? (
						error ? (
							<Text style={[styles.empty, muted]}>{friendlyMessage(error, "Sin conexión. Reintentando…")}</Text>
						) : (
							<ActivityIndicator style={styles.empty} color={colors.businessBg} />
						)
					) : floor.count === 0 ? (
						<Text style={[styles.empty, muted]}>
							{floor.is_owner ? "Pon cuántas mesas tienes en Perfil › Mesas y comanda." : "El dueño todavía no pone cuántas mesas hay."}
						</Text>
					) : (
						<>
							<View style={styles.chips}>
								<Chip label={`Mis mesas (${myAccounts.length})`} active={onlyMine} onPress={() => setMine(true)} />
								<Chip label="Todas" active={!onlyMine} onPress={() => setMine(false)} />
							</View>
							<View style={styles.grid}>
								{numbers.map((n) => {
									const account = byNumber.get(n);
									const state = tableState(account);
									return (
										<View key={n} style={{ width: `${100 / columns}%`, padding: Spacing.xs }}>
											<TouchableOpacity
												style={[
													styles.card,
													{ backgroundColor: tones[state].bg, borderColor: account && account.id === selected ? colors.businessBg : colors.borderLight },
												]}
												onPress={() => (account ? openAccount(account) : setOpening(n))}
												accessibilityRole="button"
												accessibilityLabel={`Mesa ${n}, ${TABLE_LABELS[state]}`}
											>
												<Text style={[styles.number, strong]}>Mesa {n}</Text>
												<Text style={[styles.bold, { color: tones[state].fg }]}>{TABLE_LABELS[state]}</Text>
												{account && (
													<>
														<Text style={[styles.small, strong]} numberOfLines={1}>
															{account.waiter_id === floor.me ? "Tú" : (account.waiter_name ?? "Sin responsable")}
														</Text>
														<Text style={[styles.small, muted]}>
															{money(account.total)} · {since(account.opened_at)}
														</Text>
													</>
												)}
											</TouchableOpacity>
										</View>
									);
								})}
							</View>
						</>
					)}
				</ScrollView>
				{wide && (
					<View style={[styles.panel, { borderColor: colors.borderLight, backgroundColor: colors.surfaceLight }]}>
						{current ? (
							<>
								<Text style={[styles.panelTitle, strong]}>Mesa {current.number}</Text>
								<AccountView
									key={current.id}
									accountId={current.id}
									floor={floor}
									active={focused}
									onAdd={() => navigation.navigate("TableMenu", { accountId: current.id, number: current.number })}
									onClosed={() => {
										setSelected(null);
										void reload();
									}}
								/>
							</>
						) : (
							<Text style={[styles.empty, muted]}>Toca una mesa para ver su cuenta.</Text>
						)}
					</View>
				)}
			</View>
			{floor && <OpenTableSheet number={opening} floor={floor} loading={busy} onClose={() => setOpening(null)} onOpen={open} />}
		</View>
	);
};

const styles = StyleSheet.create({
	flex: { flex: 1 },
	row: { flexDirection: "row" },
	header: { flexDirection: "row", alignItems: "center", gap: Spacing.sm, paddingHorizontal: Spacing.md, paddingVertical: Spacing.sm, borderBottomWidth: 1 },
	label: { fontSize: FontSize.sm },
	title: { fontSize: FontSize.xl, fontWeight: FontWeight.bold },
	content: { padding: Spacing.sm, gap: Spacing.sm },
	banner: { flexDirection: "row", alignItems: "center", gap: Spacing.sm, padding: Spacing.md, borderRadius: BorderRadius.lg },
	chips: { flexDirection: "row", gap: Spacing.sm, paddingHorizontal: Spacing.xs },
	grid: { flexDirection: "row", flexWrap: "wrap" },
	card: { borderWidth: 1, borderRadius: BorderRadius.lg, padding: Spacing.md, gap: 2, minHeight: 112 },
	number: { fontSize: FontSize.lg, fontWeight: FontWeight.bold },
	bold: { fontWeight: FontWeight.semibold },
	small: { fontSize: FontSize.sm },
	empty: { padding: Spacing.xl, textAlign: "center" },
	panel: { width: PANEL_WIDTH, borderLeftWidth: 1 },
	panelTitle: { fontSize: FontSize.xl, fontWeight: FontWeight.bold, paddingHorizontal: Spacing.md, paddingTop: Spacing.md },
});
