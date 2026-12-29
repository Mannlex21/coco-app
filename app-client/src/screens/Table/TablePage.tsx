// La mesa del cliente: `…/store/customer/mesa?c=CODE`, desde el QR del cartel y sin cuenta (diseno/comanda 06 y 07).
// Ve el menú, manda su pedido al mesero, sigue en qué va y pide la cuenta. Paga en el local.
import { useEffect, useRef, useState } from "react";
import { ActivityIndicator, Platform, ScrollView, StyleSheet, useWindowDimensions, View } from "react-native";
import { SafeAreaProvider, SafeAreaView } from "react-native-safe-area-context";
import { Ionicons } from "@expo/vector-icons";
import { CocoWordmark } from "@coco/shared/components/CocoWordmark";
import { PrimaryButton } from "@coco/shared/components/PrimaryButton";
import { SecondaryButton } from "@coco/shared/components/SecondaryButton";
import { Stepper } from "@coco/shared/components/Stepper";
import { FormGroupLabel } from "@coco/shared/components/FormHeadings";
import { Text } from "@coco/shared/components/Typography";
import { BorderRadius, FontSize, FontWeight, Spacing } from "@coco/shared/config/theme";
import { useAppFonts } from "@coco/shared/hooks";
import { useAppStore } from "@coco/shared/hooks/useAppStore";
import { useTheme } from "@coco/shared/hooks/useTheme";
import { SupabaseProvider, useSupabaseContext } from "@coco/shared/providers/SupabaseContext";
import { call, requestId, useLive } from "@coco/shared/tables/api";
import { addLine, lineKey, linesCount, linesTotal, money, setQuantity, toItems, type Line } from "@coco/shared/tables/logic";
import { MenuPicker } from "@coco/shared/tables/MenuPicker";
import { friendlyMessage } from "@coco/shared/utils/friendlyError";
import { supabase } from "@/infrastructure/supabase/config";

export const isTableUrl = Platform.OS === "web" && window.location.pathname.replace(/\/+$/, "").endsWith("/mesa");

/** Desde este ancho, el pedido va a un lado del menú. */
const SPLIT_WIDTH = 900;

interface PublicTable {
	business_id: string;
	business: string;
	timezone: string;
	number: number;
	bill_requested: boolean;
	total: number;
	items: { name: string; quantity: number; unit_price: number; state: "client" | "sent" | "prep" | "ready" | "served"; modifiers: string[] }[];
}

export const TablePage = () => {
	const fontsReady = useAppFonts();
	useEffect(() => {
		document.title = "Coco · Tu mesa";
		useAppStore.getState().setAppRole("client");
	}, []);
	if (!fontsReady) return null;
	return (
		<SafeAreaProvider>
			<SupabaseProvider supabaseClient={supabase}>
				<Table code={new URLSearchParams(window.location.search).get("c") ?? ""} />
			</SupabaseProvider>
		</SafeAreaProvider>
	);
};

const Table = ({ code }: { code: string }) => {
	const { colors } = useTheme();
	const client = useSupabaseContext();
	const { width } = useWindowDimensions();
	const split = width >= SPLIT_WIDTH;
	// undefined = todavía no responde; null = el código ya no sirve.
	const live = useLive<{ table: PublicTable | null }>(async () => ({ table: await call<PublicTable | null>(client, "table_public", { p_code: code }) }));
	const table = live.data?.table;
	const [lines, setLines] = useState<Line[]>([]);
	const [view, setView] = useState<"menu" | "order">("menu");
	const [sending, setSending] = useState(false);
	const [error, setError] = useState<string | null>(null);
	// El mismo identificador mientras no cambie el pedido: un reintento no lo duplica.
	const request = useRef(requestId());

	const change = (next: Line[]) => {
		request.current = requestId();
		setLines(next);
		setError(null);
	};

	const muted = { color: colors.textSecondaryLight };
	const strong = { color: colors.textPrimaryLight };

	if (!table) {
		return (
			<SafeAreaView style={[styles.center, { backgroundColor: colors.backgroundLight }]}>
				<CocoWordmark color={colors.clientBg} />
				{live.data ? (
					<Text style={[styles.message, strong]}>Este código de mesa ya no sirve. Avisa al mesero.</Text>
				) : live.error ? (
					<Text style={[styles.message, muted]}>{friendlyMessage(live.error, "Sin conexión. Reintentando…")}</Text>
				) : (
					<ActivityIndicator color={colors.clientBg} />
				)}
			</SafeAreaView>
		);
	}

	const run = async (fn: string, args: Record<string, unknown>) => {
		setSending(true);
		setError(null);
		try {
			await call(client, fn, args);
			await live.reload();
			return true;
		} catch (e) {
			setError(friendlyMessage(e instanceof Error ? e.message : "", "No se pudo enviar. Inténtalo de nuevo."));
			return false;
		} finally {
			setSending(false);
		}
	};

	const send = async () => {
		if (await run("table_public_order", { p_code: code, p_items: toItems(lines), p_request: request.current })) change([]);
	};

	const counts: Record<string, number> = {};
	for (const line of lines) counts[line.productId] = (counts[line.productId] ?? 0) + line.quantity;
	const hasOrder = table.items.length > 0;

	const billButton = (
		<View style={styles.half}>
			<SecondaryButton
				title={table.bill_requested ? "Cuenta pedida" : "Pedir la cuenta"}
				onPress={() => void run("table_public_bill", { p_code: code })}
				disabled={!hasOrder || table.bill_requested || sending}
			/>
		</View>
	);

	const menu = (
		<MenuPicker
			cards
			business={{ id: table.business_id, timezone: table.timezone }}
			counts={counts}
			onAdd={(line) => change(addLine(lines, line))}
			columns={width >= 1300 ? 2 : 1}
		/>
	);

	// Lo que falta del pedido más atrasado marca en qué va todo.
	const has = (...states: PublicTable["items"][number]["state"][]) => table.items.some((i) => states.includes(i.state));
	const step = has("client") ? 1 : has("sent", "prep") ? 2 : 4;
	// Con todo servido ya no hay nada que seguir.
	const following = has("client", "sent", "prep", "ready");
	const STEPS = [
		["Enviado", ""],
		["El mesero lo está confirmando", "Pasa antes de llegar a cocina"],
		["En preparación", ""],
		["Listo", "Te lo llevan a la mesa"],
	];

	const card = [styles.card, { borderColor: colors.borderLight, backgroundColor: colors.surfaceLight }];
	const order = (
		<ScrollView style={styles.flex} contentContainerStyle={styles.order}>
			{lines.length > 0 && (
				<View style={card}>
					<FormGroupLabel>Por enviar</FormGroupLabel>
					{lines.map((line) => {
						const key = lineKey(line);
						const detail = [...line.modifiers.map((m) => m.name), line.note].filter(Boolean).join(" · ");
						return (
							<View key={key} style={styles.line}>
								<View style={styles.flex}>
									<Text style={strong}>{line.name}</Text>
									<Text style={[styles.small, muted]}>
										{money(line.unitPrice * line.quantity)}
										{detail ? ` · ${detail}` : ""}
									</Text>
								</View>
								<Stepper
									small
									trash={line.quantity === 1}
									value={line.quantity}
									onMinus={() => change(setQuantity(lines, key, line.quantity - 1))}
									onPlus={() => change(setQuantity(lines, key, line.quantity + 1))}
									plusDisabled={line.quantity >= line.max}
								/>
							</View>
						);
					})}
					<PrimaryButton title="Enviar al mesero" onPress={send} loading={sending} />
				</View>
			)}
			{hasOrder && (
				<>
					{following && (
						<View style={card}>
							<Text style={[styles.heading, strong]}>Pedido enviado</Text>
							{STEPS.map(([title, detail], index) => {
								const done = index < step;
								const current = index === step && step < 4;
								return (
									<View key={title} style={styles.line}>
										<Ionicons
											name={done ? "checkmark-circle" : current ? "time" : "ellipse-outline"}
											size={22}
											color={done ? colors.success : current ? colors.warning : colors.borderStrong}
										/>
										<View style={styles.flex}>
											<Text style={[styles.bold, strong]}>{title}</Text>
											{!!detail && <Text style={[styles.small, muted]}>{detail}</Text>}
										</View>
									</View>
								);
							})}
						</View>
					)}
					<View style={card}>
						<FormGroupLabel>En tu cuenta</FormGroupLabel>
						{table.items.map((item, index) => (
							<View key={index} style={styles.line}>
								<Text style={[styles.bold, strong]}>{item.quantity}×</Text>
								<View style={styles.flex}>
									<Text style={strong}>{item.name}</Text>
									{item.modifiers.length > 0 && <Text style={[styles.small, { color: colors.warning }]}>{item.modifiers.join(" · ")}</Text>}
								</View>
								<Text style={[styles.bold, strong]}>{money(item.quantity * item.unit_price)}</Text>
							</View>
						))}
						<View style={[styles.line, styles.total, { borderColor: colors.borderLight }]}>
							<Text style={[styles.flex, muted]}>Total</Text>
							<Text style={[styles.heading, strong]}>{money(table.total)}</Text>
						</View>
						<Text style={[styles.small, muted]}>Pagas en el local.</Text>
					</View>
				</>
			)}
			{!hasOrder && !lines.length && <Text style={[styles.message, muted]}>Todavía no has pedido nada.</Text>}
		</ScrollView>
	);

	return (
		<SafeAreaView style={[styles.flex, styles.page, { backgroundColor: colors.backgroundLight }]}>
			<View style={[styles.header, { backgroundColor: colors.surfaceLight, borderColor: colors.borderLight }]}>
				<View style={styles.flex}>
					<Text style={[styles.heading, strong]} numberOfLines={1}>{table.business}</Text>
					<Text style={[styles.small, muted]}>Pide desde tu mesa</Text>
				</View>
				<View style={[styles.badge, { backgroundColor: colors.clientLight }]}>
					<Ionicons name="restaurant" size={14} color={colors.textPrimaryLight} />
					<Text style={[styles.bold, strong]}>Mesa {table.number}</Text>
				</View>
			</View>
			{split ? (
				<View style={styles.split}>
					<View style={styles.flex}>{menu}</View>
					<View style={[styles.panel, { borderColor: colors.borderLight }]}>{order}</View>
				</View>
			) : (
				<View style={styles.flex}>{view === "menu" ? menu : order}</View>
			)}
			<View style={[styles.footer, { backgroundColor: colors.surfaceLight, borderColor: colors.borderLight }]}>
				{lines.length > 0 && (
					<View style={styles.line}>
						<Text style={[styles.flex, muted]}>
							{linesCount(lines)} {linesCount(lines) === 1 ? "producto" : "productos"}
						</Text>
						<Text style={[styles.bold, strong]}>{money(linesTotal(lines))}</Text>
					</View>
				)}
				{!!error && <Text style={{ color: colors.error, textAlign: "center" }}>{error}</Text>}
				<View style={styles.buttons}>
					{billButton}
					{!split && (
						<View style={styles.half}>
							<PrimaryButton
								title={view === "order" ? "Agregar más" : lines.length || hasOrder ? "Ver pedido" : "Ver mi mesa"}
								onPress={() => setView(view === "menu" ? "order" : "menu")}
							/>
						</View>
					)}
				</View>
			</View>
		</SafeAreaView>
	);
};

const styles = StyleSheet.create({
	flex: { flex: 1 },
	page: { minHeight: "100%" },
	center: { flex: 1, minHeight: "100%", alignItems: "center", justifyContent: "center", gap: Spacing.lg, padding: Spacing.lg },
	message: { textAlign: "center", fontSize: FontSize.md },
	header: { flexDirection: "row", alignItems: "center", gap: Spacing.sm, padding: Spacing.md, borderBottomWidth: 1 },
	badge: { flexDirection: "row", alignItems: "center", gap: 4, borderRadius: BorderRadius.md, paddingHorizontal: Spacing.sm, paddingVertical: 4 },
	split: { flex: 1, flexDirection: "row" },
	panel: { width: 380, borderLeftWidth: 1 },
	order: { padding: Spacing.md, gap: Spacing.md, width: "100%", maxWidth: 640, alignSelf: "center" },
	card: { borderWidth: 1, borderRadius: BorderRadius.lg, padding: Spacing.md, gap: Spacing.sm },
	line: { flexDirection: "row", alignItems: "center", gap: Spacing.sm },
	total: { borderTopWidth: 1, paddingTop: Spacing.sm },
	heading: { fontSize: FontSize.lg, fontWeight: FontWeight.bold },
	bold: { fontWeight: FontWeight.semibold },
	small: { fontSize: FontSize.sm },
	footer: { borderTopWidth: 1, padding: Spacing.md, gap: Spacing.sm },
	buttons: { flexDirection: "row", gap: Spacing.sm, justifyContent: "center" },
	half: { flex: 1, maxWidth: 420 },
});
