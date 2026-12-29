// Pantallas de una mesa: su cuenta y el menú para tomar la orden.
import { useEffect } from "react";
import { StyleSheet, View } from "react-native";
import { useIsFocused } from "@react-navigation/native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { PrimaryButton } from "@coco/shared/components/PrimaryButton";
import { ScreenHeader } from "@coco/shared/components/ScreenHeader";
import { SecondaryButton } from "@coco/shared/components/SecondaryButton";
import { Text } from "@coco/shared/components/Typography";
import { FontSize, Spacing } from "@coco/shared/config/theme";
import { useAppStore } from "@coco/shared/hooks/useAppStore";
import { useBusinessStore } from "@coco/shared/hooks/useBusinessStore";
import { useIsWide } from "@coco/shared/hooks/useIsTablet";
import { useTheme } from "@coco/shared/hooks/useTheme";
import { MenuPicker } from "@coco/shared/tables/MenuPicker";
import { addLine, linesCount, linesTotal, money, type Line } from "@coco/shared/tables/logic";
import { useRotation } from "@/hooks/useRotation";
import { AccountView, useAccountActions } from "./AccountView";
import { useFloor } from "./store";

/** El panel de la cuenta junto al menú o a la rejilla. */
export const PANEL_WIDTH = 380;

const useAccountRoute = (navigation: any, route: any) => {
	const focused = useIsFocused();
	useRotation(focused);
	// El aviso de otro negocio cambia de negocio: el salón y los permisos son los de esa mesa.
	const businessId: string | undefined = route.params.businessId;
	const target = useBusinessStore((s) => s.businesses.find((b) => b.id === businessId));
	const current = useAppStore((s) => s.activeBusiness?.id);
	const setActiveBusiness = useAppStore((s) => s.setActiveBusiness);
	useEffect(() => {
		if (target && target.id !== current) setActiveBusiness(target);
		// Solo al abrir el aviso; después se puede cambiar de negocio con normalidad.
		// eslint-disable-next-line react-hooks/exhaustive-deps
	}, [target?.id]);
	const floor = useFloor(focused).data;
	const accountId: string = route.params.accountId;
	const number = floor?.accounts.find((a) => a.id === accountId)?.number ?? route.params.number;
	const back = () => (navigation.canGoBack() ? navigation.goBack() : navigation.navigate("Tabs"));
	return { focused, floor, accountId, number, back, title: number ? `Mesa ${number}` : "Mesa" };
};

const Header = ({ title, onBack }: { title: string; onBack: () => void }) => {
	const { colors } = useTheme();
	return (
		<View style={{ borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: colors.borderLight }}>
			<ScreenHeader step title={title} onBack={onBack} fontSizeTitle={FontSize.xl} />
		</View>
	);
};

export const TableAccountScreen = ({ navigation, route }: any) => {
	const { colors } = useTheme();
	const insets = useSafeAreaInsets();
	const { focused, floor, accountId, number, back, title } = useAccountRoute(navigation, route);
	return (
		<View style={[styles.flex, { backgroundColor: colors.backgroundLight, paddingBottom: insets.bottom }]}>
			<Header title={title} onBack={back} />
			<View style={styles.column}>
				<AccountView
					accountId={accountId}
					floor={floor}
					active={focused}
					onAdd={() => navigation.navigate("TableMenu", { accountId, number })}
					onClosed={back}
				/>
			</View>
		</View>
	);
};

export const TableMenuScreen = ({ navigation, route }: any) => {
	const { colors } = useTheme();
	const insets = useSafeAreaInsets();
	const wide = useIsWide();
	const business = useAppStore((s) => s.activeBusiness);
	const { focused, floor, accountId, number, back, title } = useAccountRoute(navigation, route);
	const { data, lines, setLines, send, busy, canModify } = useAccountActions(accountId, floor, focused && !wide);
	if (!business) return null;

	const counts: Record<string, number> = {};
	for (const line of lines) counts[line.productId] = (counts[line.productId] ?? 0) + line.quantity;
	const add = (line: Line) => setLines(accountId, addLine(lines, line));
	const toAccount = () => navigation.navigate("TableAccount", { accountId, number });

	const menu = <MenuPicker business={business} counts={counts} onAdd={add} columns={wide ? 2 : 1} />;

	return (
		<View style={[styles.flex, { backgroundColor: colors.backgroundLight, paddingBottom: insets.bottom }]}>
			<Header title={title} onBack={back} />
			{wide ? (
				<View style={styles.split}>
					<View style={styles.flex}>{menu}</View>
					<View style={[styles.panel, { borderColor: colors.borderLight }]}>
						<AccountView accountId={accountId} floor={floor} active={focused} onClosed={() => navigation.navigate("Tabs")} />
					</View>
				</View>
			) : (
				<>
					<View style={styles.column}>{menu}</View>
					<View style={[styles.footer, { borderColor: colors.borderLight, backgroundColor: colors.surfaceLight }]}>
						{lines.length > 0 && (
							<Text style={{ color: colors.textPrimaryLight, textAlign: "center" }}>
								{linesCount(lines)} por enviar · {money(linesTotal(lines))}
							</Text>
						)}
						<View style={styles.buttons}>
							<View style={styles.half}>
								<SecondaryButton title="Ver cuenta" onPress={toAccount} />
							</View>
							<View style={styles.half}>
								<PrimaryButton
									title="Enviar a cocina"
									onPress={async () => {
										if (await send()) toAccount();
									}}
									loading={busy}
									disabled={!lines.length || !data || !canModify}
								/>
							</View>
						</View>
					</View>
				</>
			)}
		</View>
	);
};

const styles = StyleSheet.create({
	flex: { flex: 1 },
	column: { flex: 1, width: "100%", maxWidth: 720, alignSelf: "center" },
	split: { flex: 1, flexDirection: "row" },
	panel: { width: PANEL_WIDTH, borderLeftWidth: 1 },
	footer: { borderTopWidth: StyleSheet.hairlineWidth, padding: Spacing.md, gap: Spacing.sm },
	buttons: { flexDirection: "row", gap: Spacing.sm, justifyContent: "center" },
	half: { flex: 1, maxWidth: 420 },
});
