// Tablero de la comanda de cocina (diseno/comanda/12-cocina-variantes, B), igual en la app y en el navegador.
import { useEffect, useRef, useState } from "react";
import { Modal, Platform, Pressable, ScrollView, StyleSheet, useWindowDimensions, View } from "react-native";
import AsyncStorage from "@react-native-async-storage/async-storage";
import { Ionicons } from "@expo/vector-icons";
import { useAudioPlayer } from "expo-audio";
import { useKeepAwake } from "expo-keep-awake";
import { AppSwitch } from "@coco/shared/components/AppSwitch";
import { CocoWordmark } from "@coco/shared/components/CocoWordmark";
import { Chip } from "@coco/shared/components/Chip";
import { PrimaryButton } from "@coco/shared/components/PrimaryButton";
import { SecondaryButton } from "@coco/shared/components/SecondaryButton";
import { SegmentedChoice } from "@coco/shared/components/SegmentedChoice";
import { Text } from "@coco/shared/components/Typography";
import { BorderRadius, Colors, FontSize, FontWeight, Spacing } from "@coco/shared/config/theme";
import { useTheme } from "@coco/shared/hooks/useTheme";
import { friendlyMessage } from "@coco/shared/utils/friendlyError";
import {
	minutesSince,
	nextState,
	orderLabel,
	pendingCount,
	pendingIds,
	totalsToPrepare,
	waitTone,
	type ItemState,
	type KitchenFeed,
	type KitchenItem,
	type KitchenOrder,
} from "./kitchen";

/** El semáforo es igual en claro y en oscuro: letra blanca sobre el color fuerte. */
const TONES = { ok: Colors.light.success, warn: Colors.light.warning, late: Colors.light.error, none: Colors.light.textSecondaryLight };
const COLUMN = 280;
const GAP = Spacing.sm;

/** El coral va al revés que el tema: la placa de la hora es clara de noche y oscura de día. `coral(true)` es el de fondo claro. */
const coral = (isDark: boolean) => (isDark ? "#c2452a" : "#ff8a6b");
const clock = (time: string | number) => new Date(time).toLocaleTimeString("es-MX", { hour: "numeric", minute: "2-digit" });

const write = (key: string, value: string) => void AsyncStorage.setItem(`coco:kitchen:${key}`, value);
const BEEP = require("../../../assets/sounds/negocio_1_timbre.wav");

interface Props {
	feed: Extract<KitchenFeed, { state: "ok" }>;
	error: string | null;
	updatedAt: number;
	onItem: (order: string, item: string, state: ItemState) => void;
	onDone: (order: string, done: boolean, items: string[]) => void;
	onDark: (dark: boolean) => void;
	/** En la app se puede salir de la cocina; en el navegador no hay a dónde. */
	onExit?: () => void;
}

export const KitchenBoard = ({ feed, error, updatedAt, onItem, onDone, onDark, onExit }: Props) => {
	const { colors, isDark } = useTheme();
	const { width } = useWindowDimensions();
	const narrow = width < 600;
	// Más angosto que esto, la placa de la hora no cabe junto a los filtros y ocupa su propio renglón.
	/** Desde aquí caben marca, pestañas al centro, botones y hora en un solo renglón. */
	const oneRow = width >= 1200;
	const columns = Math.max(1, Math.floor(width / COLUMN));
	const [tab, setTab] = useState<"active" | "done">("active");
	// Al cerrar se conserva cuál era: la ventana no cambia de contenido mientras se desvanece.
	const [panel, setPanel] = useState<"totals" | "settings">("totals");
	const [panelOpen, setPanelOpen] = useState(false);
	const [sound, setSound] = useState(true);
	const [large, setLarge] = useState(false);
	const [confirm, setConfirm] = useState<string | null>(null);
	const [now, setNow] = useState(Date.now);
	const player = useAudioPlayer(BEEP);
	// El navegador solo deja sonar después de que alguien toca la página; la app, siempre.
	const [soundReady, setSoundReady] = useState(Platform.OS !== "web");
	const seen = useRef<Set<string> | null>(null);

	const orders = feed.orders.filter((o) => o.done === (tab === "done"));
	const pending = pendingIds(feed.orders);

	const beep = () => {
		player.seekTo(0);
		player.play();
	};

	const unlockSound = () => {
		setSoundReady(true);
		beep();
	};

	const ids = pending.join();
	useEffect(() => {
		const current = ids ? ids.split(",") : [];
		if (sound && seen.current && current.some((id) => !seen.current!.has(id))) beep();
		seen.current = new Set([...(seen.current ?? []), ...current]);
		// Solo al cambiar las comandas.
		// eslint-disable-next-line react-hooks/exhaustive-deps
	}, [ids]);

	useEffect(() => {
		const timer = setInterval(() => setNow(Date.now()), 15_000);
		return () => clearInterval(timer);
	}, []);

	// Que la pantalla de la cocina no se apague.
	useKeepAwake();

	useEffect(() => {
		AsyncStorage.multiGet(["coco:kitchen:sound", "coco:kitchen:large"]).then(([[, sounds], [, big]]) => {
			setSound(sounds !== "off");
			setLarge(big === "on");
		});
	}, []);

	// «Lista» avisa al cliente y no siempre se puede deshacer: pide un segundo toque.
	useEffect(() => {
		if (!confirm) return;
		const timer = setTimeout(() => setConfirm(null), 3000);
		return () => clearTimeout(timer);
	}, [confirm]);

	// Las mesas mandan lo que se ve: algo que llegue justo al tocar no queda como listo.
	const done = (order: KitchenOrder, value: boolean) => onDone(order.id, value, order.items.map((i) => i.id));

	const finish = (order: KitchenOrder) => {
		if (confirm !== order.id) return setConfirm(order.id);
		setConfirm(null);
		done(order, true);
	};

	const open = (which: "totals" | "settings") => {
		setPanel(which);
		setPanelOpen(true);
	};

	const footer = (order: KitchenOrder) => {
		if (order.cancelled) return <SecondaryButton title="Quitar" onPress={() => done(order, true)} />;
		if (!order.done) {
			return (
				<PrimaryButton
					title={confirm === order.id ? "¿Confirmar?" : "Lista"}
					icon="checkmark"
					onPress={() => finish(order)}
					style={{ backgroundColor: colors.textPrimaryLight }}
				/>
			);
		}
		if (order.can_return) return <SecondaryButton title="Regresar" onPress={() => done(order, false)} />;
		return (
			<Text style={[styles.sent, { color: colors.textSecondaryLight }]}>
				{order.fulfillment === "pickup" ? "Se avisó al cliente" : order.fulfillment === "table" ? "Ya en la mesa" : "Ya salió"}
			</Text>
		);
	};

	const brand = (
		<View style={styles.brandBox}>
			<CocoWordmark width={110} color={colors.businessBg} />
			<View style={[styles.divider, { backgroundColor: coral(isDark) }]} />
			<Text style={[styles.brand, { color: colors.textPrimaryLight }]}>Cocina</Text>
		</View>
	);
	const tabs = (
		<View style={styles.tabs}>
			<Chip large label="Activas" suffix={
				<>
					<Text style={styles.count}> · </Text>
					<Text style={[styles.count, { color: coral(tab === "active" ? isDark : true) }]}>{pendingCount(feed.orders)}</Text>
				</>
			} active={tab === "active"} activeColor={colors.textPrimaryLight} onPress={() => setTab("active")} />
			<Chip large label={narrow ? "Hechas" : "Completadas"} active={tab === "done"} activeColor={colors.textPrimaryLight} onPress={() => setTab("done")} />
		</View>
	);
	const tools = (
		<>
			<Chip large label={narrow ? "" : "Agrupar"} icon="layers-outline" accessibilityLabel="Agrupar" onPress={() => open("totals")} />
			<Chip large label="" icon="settings-outline" accessibilityLabel="Ajustes" onPress={() => open("settings")} />
		</>
	);

	return (
		<View style={[styles.page, { backgroundColor: colors.backgroundLight }]}>
			{!!error && (
				<View style={[styles.banner, { backgroundColor: colors.error }]} accessibilityLiveRegion="assertive">
					<Text style={[styles.bannerText, { color: colors.textOnStrong }]}>
						{friendlyMessage(error, "Sin conexión")} · datos de las {clock(updatedAt)}
					</Text>
				</View>
			)}

			<View style={[styles.bar, !oneRow && styles.barStacked, { backgroundColor: colors.surfaceLight, borderColor: colors.borderLight }]}>
				{oneRow ? (
					// Los dos lados miden lo mismo: así las pestañas quedan al centro de la pantalla.
					<>
						<View style={styles.side}>{brand}</View>
						{tabs}
						<View style={[styles.side, styles.end]}>
							{tools}
							<Clock />
						</View>
					</>
				) : (
					<>
						<View style={styles.topRow}>
							{narrow ? (
								<Clock block />
							) : (
								<>
									{brand}
									<View style={styles.grow} />
								</>
							)}
							{tools}
							{!narrow && <Clock />}
						</View>
						{tabs}
					</>
				)}
			</View>

			{orders.length === 0 ? (
				<View style={styles.empty}>
					<Text style={[styles.emptyText, { color: colors.textPrimaryLight }]}>
						{tab === "active" ? "Sin comandas por preparar" : "Todavía no hay comandas completadas"}
					</Text>
					<Text style={{ color: colors.textSecondaryLight }}>{feed.business} · {feed.screen}</Text>
				</View>
			) : (
				<ScrollView key={tab} style={styles.grow} contentContainerStyle={styles.grid}>
					{/* Se reparten por turnos: se leen de izquierda a derecha, la más antigua primero, sin huecos. */}
					{Array.from({ length: columns }, (_, column) => (
						<View key={column} style={styles.column}>
							{orders
								.filter((_, i) => i % columns === column)
								.map((order) => (
									<Ticket
										key={order.id}
										order={order}
										minutes={minutesSince(order.accepted_at, now)}
										tone={order.cancelled || order.done || order.scheduled_for ? "none" : waitTone(minutesSince(order.accepted_at, now), feed.warn_min, feed.late_min)}
										scale={large ? 1.25 : 1}
										onItem={onItem}
										footer={footer(order)}
									/>
								))}
						</View>
					))}
				</ScrollView>
			)}

			<Modal visible={panelOpen} transparent animationType="fade" onRequestClose={() => setPanelOpen(false)}>
				<View style={[styles.scrim, { backgroundColor: colors.scrim }]}>
					<View style={[styles.sheet, { backgroundColor: colors.surfaceLight }]}>
						<View style={styles.sheetHead}>
							<Text style={[styles.sheetTitle, { color: colors.textPrimaryLight }]}>{panel === "totals" ? "Por preparar" : "Ajustes"}</Text>
							<Pressable onPress={() => setPanelOpen(false)} accessibilityRole="button" accessibilityLabel="Cerrar" hitSlop={12}>
								<Ionicons name="close" size={26} color={colors.textPrimaryLight} />
							</Pressable>
						</View>
						{panel === "totals" ? (
							<ScrollView>
								{totalsToPrepare(feed.orders).map((t) => (
									<View key={t.name} style={[styles.total, { borderColor: colors.borderLight }]}>
										<Text style={[styles.grow, styles.totalName, { color: colors.textPrimaryLight }]}>{t.name}</Text>
										<Text style={[styles.quantity, { color: colors.textPrimaryLight }]}>{t.quantity}</Text>
									</View>
								))}
								{totalsToPrepare(feed.orders).length === 0 && (
									<Text style={{ color: colors.textSecondaryLight }}>No hay nada pendiente.</Text>
								)}
							</ScrollView>
						) : (
							<>
								<View style={styles.setting}>
									<Text style={[styles.totalName, { color: colors.textPrimaryLight }]}>Sonido al entrar una comanda</Text>
									<AppSwitch
										value={sound}
										onValueChange={(on) => {
											setSound(on);
											write("sound", on ? "on" : "off");
											if (on) unlockSound();
										}}
									/>
								</View>
								{sound && !soundReady && <SecondaryButton title="Activar sonido en este navegador" onPress={unlockSound} />}
								<View style={styles.setting}>
									<Text style={[styles.totalName, { color: colors.textPrimaryLight }]}>Modo oscuro</Text>
									<AppSwitch
										value={isDark}
										onValueChange={onDark}
									/>
								</View>
								<SegmentedChoice
									label="Letra"
									value={large ? "on" : "off"}
									options={[
										{ value: "off", label: "Normal" },
										{ value: "on", label: "Grande" },
									]}
									onChange={(value) => {
										setLarge(value === "on");
										write("large", value);
									}}
								/>
								{!!onExit && (
									<SecondaryButton
										title="Cerrar cocina"
										onPress={() => {
											setPanelOpen(false);
											onExit();
										}}
									/>
								)}
							</>
						)}
					</View>
				</View>
			</Modal>
		</View>
	);
};

/**
 * La hora en una placa de color invertido (diseno/comanda/14-reloj, 1). Aparte para que solo ella se redibuje,
 * y solo al cambiar el minuto. `block`: a todo el ancho.
 */
const Clock = ({ block }: { block?: boolean }) => {
	const { colors, isDark } = useTheme();
	const [time, setTime] = useState(() => clock(Date.now()));
	useEffect(() => {
		const timer = setInterval(() => setTime(clock(Date.now())), 1000);
		return () => clearInterval(timer);
	}, []);
	// «3:45 p.m.»: los números grandes; el «p.m.» y la fecha al lado.
	const [digits, ...suffix] = time.split(/\s+/);
	const day = new Date().toLocaleDateString("es-MX", { weekday: "short", day: "numeric", month: "short" }).replace(/[.,]| de\b/g, "");
	const date = day.charAt(0).toUpperCase() + day.slice(1);
	const ink = { color: colors.surfaceLight };
	return (
		<View
			style={[styles.plate, block && styles.plateBlock, { backgroundColor: colors.textPrimaryLight }]}
			accessible
			accessibilityLabel={`Hora: ${time}, ${date}`}
		>
			<Text style={[styles.digits, ink]}>{digits}</Text>
			<View style={[styles.date, { borderColor: isDark ? "rgba(32,28,24,.18)" : "rgba(255,255,255,.22)" }]}>
				{suffix.length > 0 && <Text style={[styles.dateText, { color: coral(isDark) }]}>{suffix.join(" ")}</Text>}
				<Text style={[styles.dateText, ink]}>{date}</Text>
			</View>
		</View>
	);
};

const Ticket = ({ order, minutes, tone, scale, onItem, footer }: {
	order: KitchenOrder;
	minutes: number;
	tone: keyof typeof TONES;
	scale: number;
	onItem: Props["onItem"];
	footer: React.ReactNode;
}) => {
	const { colors } = useTheme();
	const white = { color: Colors.light.textOnStrong };
	// Un encargo lleva su hora en vez del tiempo de espera; lo completado ya no corre.
	const table = order.fulfillment === "table" ? [order.people && `${order.people} pers.`, order.waiter].filter(Boolean).join(" · ") : "";
	const state = order.cancelled
		? "Cancelado · no preparar"
		: order.scheduled_for
			? `Para las ${clock(order.scheduled_for)}`
			: order.done
				? `Entró ${clock(order.accepted_at)}`
				: "esperando";
	const subtitle = [table, state].filter(Boolean).join(" · ");
	const warning = [order.notes, order.deposit_pending && !order.cancelled && "Anticipo sin pagar"].filter(Boolean) as string[];

	return (
		<View style={[styles.ticket, { backgroundColor: colors.surfaceLight, borderColor: colors.borderLight }]}>
			<View style={[styles.head, { backgroundColor: TONES[tone] }]}>
				<View style={styles.grow}>
					<Text style={[styles.title, white]}>{orderLabel(order)}</Text>
					<Text style={[styles.subtitle, white]}>{subtitle}</Text>
				</View>
				{!order.cancelled && !order.done && !order.scheduled_for && (
					<Text style={[styles.minutes, white]}>
						{minutes}
						<Text style={[styles.subtitle, white]}> min</Text>
					</Text>
				)}
			</View>
			{warning.map((text) => (
				<View key={text} style={[styles.note, { backgroundColor: colors.warningLight }]}>
					<Ionicons name="alert-circle" size={16} color={colors.warning} />
					<Text style={[styles.grow, styles.noteText, { color: colors.textPrimaryLight, fontSize: FontSize.md * scale }]}>{text}</Text>
				</View>
			))}
			{order.items.map((item) => (
				<ItemRow
					key={item.id}
					item={item}
					scale={scale}
					cancelled={order.cancelled || !!item.removed}
					onPress={order.done || order.cancelled || item.removed ? undefined : () => onItem(order.id, item.id, nextState(item.state))}
				/>
			))}
			<View style={styles.foot}>{footer}</View>
		</View>
	);
};

const ItemRow = ({ item, scale, cancelled, onPress }: { item: KitchenItem; scale: number; cancelled: boolean; onPress?: () => void }) => {
	const { colors } = useTheme();
	const ready = item.state === "ready" && !cancelled;
	const prep = item.state === "prep" && !cancelled;
	const ink = {
		color: ready || cancelled ? colors.textSecondaryLight : colors.textPrimaryLight,
		textDecorationLine: ready || cancelled ? ("line-through" as const) : ("none" as const),
	};
	const detail = [...item.modifiers, item.note].filter(Boolean).join(" · ");
	const status = cancelled ? "cancelado" : ready ? "listo" : prep ? "preparando" : "pendiente";
	return (
		<Pressable
			onPress={onPress}
			disabled={!onPress}
			accessibilityRole="button"
			accessibilityLabel={`${item.quantity} ${item.name}, ${status}`}
			style={[styles.item, { borderColor: colors.borderLight }, prep && { backgroundColor: colors.infoLight }, cancelled && { backgroundColor: colors.errorLight }]}
		>
			<View
				style={[
					styles.box,
					{ borderColor: colors.borderStrong },
					prep && { borderColor: colors.info },
					ready && { borderColor: colors.success, backgroundColor: colors.success },
				]}
			>
				{prep && <Ionicons name="flame" size={15} color={colors.info} />}
				{ready && <Ionicons name="checkmark" size={16} color={colors.textOnStrong} />}
			</View>
			<Text style={[styles.quantity, ink, { fontSize: FontSize.lg * scale }]}>{item.quantity}×</Text>
			<View style={styles.grow}>
				<Text style={[ink, { fontSize: FontSize.lg * scale }]}>{item.name}</Text>
				{item.new && !cancelled && !ready && <Chip label="NUEVO" bg={colors.warningLight} fg={colors.textPrimaryLight} style={styles.new} />}
				{!!detail && <Text style={[styles.noteText, { color: colors.warning, fontSize: FontSize.md * scale }]}>{detail}</Text>}
				{item.attachment && <Text style={{ color: colors.textSecondaryLight, fontSize: FontSize.sm * scale }}>Tiene foto o archivo: ver en la app</Text>}
			</View>
		</Pressable>
	);
};

const styles = StyleSheet.create({
	page: { flex: 1, minHeight: "100%" },
	grow: { flex: 1, minWidth: 0 },
	banner: { paddingVertical: Spacing.sm, paddingHorizontal: Spacing.md, alignItems: "center" },
	bannerText: { fontSize: FontSize.md, fontWeight: FontWeight.bold, textAlign: "center" },
	bar: { flexDirection: "row", alignItems: "center", gap: Spacing.sm, paddingHorizontal: Spacing.md, paddingVertical: Spacing.sm, borderBottomWidth: 1 },
	barStacked: { flexDirection: "column", alignItems: "stretch" },
	side: { flex: 1, flexDirection: "row", alignItems: "center", gap: Spacing.sm },
	end: { justifyContent: "flex-end" },
	topRow: { flexDirection: "row", alignItems: "center", gap: Spacing.sm },
	tabs: { flexDirection: "row", justifyContent: "center", gap: Spacing.sm },
	brandBox: { flexDirection: "row", alignItems: "center", gap: Spacing.sm },
	count: { fontWeight: FontWeight.semibold },
	// El logo ya trae ~13 px de aire a cada lado; el margen iguala el otro.
	divider: { width: 8, height: 8, borderRadius: 4, marginRight: 13 },
	brand: { fontSize: FontSize.xxl, fontWeight: FontWeight.bold },
	plate: { flexDirection: "row", alignItems: "center", gap: 10, borderRadius: BorderRadius.md, paddingHorizontal: 12, height: 44 },
	plateBlock: { flex: 1, justifyContent: "space-between" },
	digits: { fontSize: 30, lineHeight: 38, fontWeight: FontWeight.black, fontVariant: ["tabular-nums"], letterSpacing: -0.5 },
	date: { borderLeftWidth: 2, paddingLeft: 10 },
	dateText: { fontSize: FontSize.sm, lineHeight: 17, fontWeight: FontWeight.semibold },
	grid: { flexDirection: "row", alignItems: "flex-start", gap: GAP, padding: GAP },
	column: { flex: 1, minWidth: 0, gap: GAP },
	empty: { flex: 1, alignItems: "center", justifyContent: "center", gap: Spacing.sm, padding: Spacing.lg },
	emptyText: { fontSize: FontSize.xl, fontWeight: FontWeight.bold, textAlign: "center" },
	ticket: { borderWidth: 1, borderRadius: BorderRadius.xl, overflow: "hidden" },
	head: { flexDirection: "row", alignItems: "center", gap: Spacing.sm, paddingHorizontal: Spacing.md, paddingVertical: Spacing.sm },
	title: { fontSize: FontSize.lg, fontWeight: FontWeight.bold },
	subtitle: { fontSize: FontSize.sm, fontWeight: FontWeight.semibold },
	minutes: { fontSize: FontSize.hero, fontWeight: FontWeight.black },
	note: { flexDirection: "row", gap: 6, alignItems: "center", paddingHorizontal: Spacing.md, paddingVertical: 6 },
	noteText: { fontWeight: FontWeight.semibold },
	item: { flexDirection: "row", alignItems: "flex-start", gap: Spacing.sm, minHeight: 48, paddingHorizontal: Spacing.md, paddingVertical: Spacing.sm, borderBottomWidth: 1 },
	box: { width: 22, height: 22, borderWidth: 2, borderRadius: 6, alignItems: "center", justifyContent: "center" },
	quantity: { fontWeight: FontWeight.bold },
	new: { alignSelf: "flex-start" },
	foot: { padding: Spacing.sm },
	sent: { textAlign: "center", minHeight: 48, paddingTop: 14, fontWeight: FontWeight.semibold },
	scrim: { flex: 1, alignItems: "center", justifyContent: "center", padding: Spacing.md },
	sheet: { width: "100%", maxWidth: 480, maxHeight: "85%", borderRadius: BorderRadius.lg, padding: Spacing.lg, gap: Spacing.sm },
	sheetHead: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: Spacing.md },
	sheetTitle: { fontSize: FontSize.xl, fontWeight: FontWeight.bold },
	total: { flexDirection: "row", alignItems: "center", gap: Spacing.md, paddingVertical: Spacing.sm, borderBottomWidth: 1 },
	totalName: { fontSize: FontSize.lg },
	setting: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: Spacing.md, paddingVertical: Spacing.sm },
});
