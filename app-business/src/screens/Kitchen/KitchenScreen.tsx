// La comanda de cocina, en la app o en cualquier navegador, sin cuenta. Muestra un QR y un código hasta que el dueño
// la vincula desde Coco Negocios; después consulta sus comandas cada pocos segundos.
import { useCallback, useEffect, useRef, useState } from "react";
import AsyncStorage from "@react-native-async-storage/async-storage";
import { ScrollView, StyleSheet } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { CocoWordmark } from "@coco/shared/components/CocoWordmark";
import { SecondaryButton } from "@coco/shared/components/SecondaryButton";
import { Text } from "@coco/shared/components/Typography";
import { FontSize, FontWeight, Spacing } from "@coco/shared/config/theme";
import { ForcedTheme, useTheme } from "@coco/shared/hooks/useTheme";
import { friendlyMessage } from "@coco/shared/utils/friendlyError";
import { QrCode } from "@/components/QrCode";
import { useRotation } from "@/hooks/useRotation";
import { KitchenBoard } from "./KitchenBoard";
import { kitchenClient } from "./kitchenApi";
import { qrText, type ItemState, type KitchenFeed } from "./kitchen";
import { readPairing, savePairing, type Pairing, holdKitchenTab } from "./pairing";

export const KitchenScreen = ({ onExit }: { onExit?: () => void }) => {
	const [dark, setDark] = useState(true);
	const [pairing, setPairing] = useState<Pairing | null>(null);
	const [feed, setFeed] = useState<KitchenFeed | null>(null);
	const [error, setError] = useState<string | null>(null);
	const [updatedAt, setUpdatedAt] = useState(0);
	// undefined = todavía no se lee lo guardado.
	const token = useRef<string | null | undefined>(undefined);
	// Solo vale la respuesta de la consulta más reciente: una atrasada no deshace lo recién marcado.
	const latest = useRef(0);
	useRotation();
	useEffect(() => holdKitchenTab(), []);

	const keep = useCallback((next: Pairing | null) => {
		token.current = next?.token ?? null;
		void savePairing(next);
		setPairing(next);
	}, []);

	const refresh = useCallback(async (): Promise<number> => {
		const turn = ++latest.current;
		if (token.current === undefined) {
			const saved = await readPairing();
			token.current = saved?.token ?? null;
			setPairing(saved);
		}
		if (!token.current) {
			const { data, error: failed } = await kitchenClient.rpc("kitchen_screen_new");
			if (failed) {
				setError(failed.message);
				return 30_000;
			}
			keep(data as unknown as Pairing);
		}
		const { data, error: failed } = await kitchenClient.rpc("kitchen_feed", { p_token: token.current! });
		if (turn !== latest.current) return 5000;
		if (failed) {
			setError(failed.message);
			return 5000;
		}
		const next = data as unknown as KitchenFeed;
		setError(null);
		if (next.state === "expired") {
			keep(null);
			setFeed(null);
			return 0;
		}
		setFeed(next);
		setUpdatedAt(Date.now());
		return next.state === "waiting" ? 3000 : 5000;
	}, [keep]);

	useEffect(() => {
		// Oscura de inicio; el interruptor de Ajustes recuerda la elección de cada pantalla.
		AsyncStorage.getItem("coco:kitchen:dark").then((value) => setDark(value !== "off"));
		let timer: ReturnType<typeof setTimeout>;
		let stopped = false;
		const tick = async () => {
			const wait = await refresh().catch(() => 5000);
			if (!stopped) timer = setTimeout(tick, wait);
		};
		tick();
		return () => {
			stopped = true;
			clearTimeout(timer);
		};
	}, [refresh]);

	const run = useCallback(
		async (call: PromiseLike<{ error: { message: string } | null }>) => {
			const { error: failed } = await call;
			await refresh();
			if (failed) setError(failed.message);
		},
		[refresh],
	);

	const setItem = useCallback(
		(order: string, item: string, state: ItemState) => {
			latest.current++;
			// Se pinta al momento; la consulta que sigue lo confirma.
			setFeed((current) =>
				current?.state !== "ok"
					? current
					: {
							...current,
							orders: current.orders.map((o) =>
								o.id !== order ? o : { ...o, items: o.items.map((i) => (i.id !== item ? i : { ...i, state })) },
							),
						},
			);
			run(kitchenClient.rpc("kitchen_item_set", { p_token: token.current!, p_order: order, p_item: item, p_state: state }));
		},
		[run],
	);

	const setDone = useCallback(
		(order: string, done: boolean, items: string[]) =>
			run(kitchenClient.rpc("kitchen_order_done", { p_token: token.current!, p_order: order, p_done: done, p_items: items })),
		[run],
	);

	const setDarkMode = (on: boolean) => {
		setDark(on);
		void AsyncStorage.setItem("coco:kitchen:dark", on ? "on" : "off");
	};

	return (
		<ForcedTheme.Provider value={dark ? "dark" : "light"}>
			<Frame>
				{feed?.state === "ok" ? (
					<KitchenBoard feed={feed} error={error} updatedAt={updatedAt} onItem={setItem} onDone={setDone} onDark={setDarkMode} onExit={onExit} />
				) : (
					<Waiting code={feed?.state === "off" ? null : (pairing?.code ?? null)} off={feed?.state === "off"} error={error} onExit={onExit} />
				)}
			</Frame>
		</ForcedTheme.Provider>
	);
};

/** Fondo del tema de la cocina hasta los bordes, sin quedar bajo las barras del sistema. */
const Frame = ({ children }: { children: React.ReactNode }) => {
	const { colors } = useTheme();
	return <SafeAreaView style={[styles.frame, { backgroundColor: colors.backgroundLight }]}>{children}</SafeAreaView>;
};

const Waiting = ({ code, off, error, onExit }: { code: string | null; off: boolean; error: string | null; onExit?: () => void }) => {
	const { colors } = useTheme();
	const muted = { color: colors.textSecondaryLight };
	const strong = { color: colors.textPrimaryLight };
	return (
		<ScrollView contentContainerStyle={styles.page}>
			<CocoWordmark color={colors.businessBg} />
			<Text style={[styles.title, strong]}>Pantalla de cocina</Text>
			{off ? (
				<Text style={[styles.text, muted]}>La comanda de cocina está apagada por ahora.</Text>
			) : code ? (
				<>
					<QrCode value={qrText(code)} label="Código QR de la pantalla" />
					<Text style={muted}>O escribe este código en la app</Text>
					<Text style={[styles.code, strong]} selectable>
						{code.slice(0, 3)} {code.slice(3)}
					</Text>
					<Text style={[styles.text, strong]}>En Coco Negocios: Perfil › Mesas y comanda</Text>
					<Text style={muted}>Esperando… el código cambia cada 5 minutos</Text>
				</>
			) : (
				<Text style={muted}>Preparando el código…</Text>
			)}
			{!!error && <Text style={[styles.text, { color: colors.error }]}>{friendlyMessage(error, "Sin conexión. Reintentando…")}</Text>}
			{!!onExit && <SecondaryButton title="Salir" onPress={onExit} style={styles.exit} />}
		</ScrollView>
	);
};

const styles = StyleSheet.create({
	frame: { flex: 1, minHeight: "100%" },
	page: { flexGrow: 1, alignItems: "center", justifyContent: "center", gap: Spacing.md, padding: Spacing.lg },
	title: { fontSize: FontSize.xxl, fontWeight: FontWeight.bold, textAlign: "center" },
	text: { fontSize: FontSize.lg, textAlign: "center" },
	code: { fontSize: 44, fontWeight: FontWeight.bold, letterSpacing: 4 },
	exit: { minWidth: 160 },
});
