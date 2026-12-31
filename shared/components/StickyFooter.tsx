// Barra fija de un formulario con su aviso flotante (§7.5): el aviso sale desde detrás de la barra (dentro de una hoja,
// desde detrás de la hoja),
// ocupa una línea, se quita solo y al tocarlo se lee completo en una hoja que crece con su contenido.
import { createContext, useCallback, useContext, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { Animated, Keyboard, ScrollView, StyleProp, StyleSheet, TouchableOpacity, useWindowDimensions, View, ViewStyle } from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { NoticeBar, NOTICE_HEIGHT } from "@coco/shared/components/NoticeBar";
import { AboveSheet, AnimatedModal } from "@coco/shared/components/AnimatedModal";
import { SecondaryButton } from "@coco/shared/components/SecondaryButton";
import { Text } from "@coco/shared/components/Typography";
import { BorderRadius, FontSize, FontWeight, Spacing } from "@coco/shared/config/theme";
import { useIsTablet } from "@coco/shared/hooks/useIsTablet";
import { useTheme } from "@coco/shared/hooks/useTheme";

const SHOW_MS = 4000;
const HEIGHT = NOTICE_HEIGHT;
// La hoja crece con su contenido hasta esta parte de la pantalla; después se desplaza.
const SHEET_MAX = 0.7;
// El mismo ancho máximo que el botón de guardar (tablet).
const MAX_WIDTH = 640;

export type NoticeKind = "error" | "success" | "warning" | "info";

interface Message {
	id: number;
	kind: NoticeKind;
	text: string;
	/** Texto completo para la hoja, si es más largo que la línea. */
	detail?: string;
	/** Se queda hasta que la pantalla lo quite (`hide`): para una condición que sigue sin cumplirse. */
	pinned?: boolean;
}

export const useNotice = () => {
	const [message, setMessage] = useState<Message | null>(null);
	const show = useCallback((kind: NoticeKind, text: string, detail?: string) => setMessage({ id: Date.now(), kind, text, detail }), []);
	const pin = useCallback((kind: NoticeKind, text: string) => setMessage({ id: Date.now(), kind, text, pinned: true }), []);
	const hide = useCallback(() => setMessage(null), []);
	return useMemo(() => ({ message, show, pin, hide }), [message, show, pin, hide]);
};

export type Notice = ReturnType<typeof useNotice>;

const ICONS = { error: "alert-circle", success: "checkmark-circle", warning: "warning", info: "information-circle" } as const;
const TITLES = { error: "Atención", success: "Listo", warning: "Aviso", info: "Información" } as const;

interface Props {
	notice: Notice;
	children: React.ReactNode;
	/** Estilo de la barra (relleno, borde, fondo). */
	style?: StyleProp<ViewStyle>;
	/** Margen lateral del aviso: el mismo que el contenido de la barra. */
	inset?: number;
	/** `false` si la barra ya está posicionada en absoluto: el aviso no necesita subirse. */
	lifted?: boolean;
	/** Aplica el estilo estándar de barra fija al fondo de la pantalla. */
	bar?: boolean;
}

export const StickyFooter = ({ notice, children, style, inset = Spacing.md, lifted = true, bar }: Props) => {
	const { colors } = useTheme();
	const insets = useSafeAreaInsets();
	const { height } = useWindowDimensions();
	const { message, hide } = notice;
	const [open, setOpen] = useState(false);
	const progress = useRef(new Animated.Value(0)).current;

	// El aviso sigue dibujado mientras baja, después de que `message` ya se quitó.
	const [shown, setShown] = useState(message);
	useEffect(() => {
		if (message) {
			setShown(message);
			progress.setValue(0);
		}
		Animated.timing(progress, { toValue: message ? 1 : 0, duration: 200, useNativeDriver: true }).start(
			({ finished }) => finished && !message && setShown(null),
		);
	}, [message, progress]);

	// Al tocarlo baja rápido y luego sube la hoja con el texto completo.
	const read = () => Animated.timing(progress, { toValue: 0, duration: 110, useNativeDriver: true }).start(() => setOpen(true));

	// Mientras se lee en la hoja no se quita.
	useEffect(() => {
		if (!message || message.pinned || open) return;
		const timer = setTimeout(hide, SHOW_MS);
		return () => clearTimeout(timer);
	}, [message, open, hide]);

	// Al cerrar la hoja el aviso fijo vuelve a su sitio; los demás se quitan.
	const close = () => {
		setOpen(false);
		if (!message?.pinned) return hide();
		Animated.timing(progress, { toValue: 1, duration: 200, useNativeDriver: true }).start();
	};

	const accent = {
		error: colors.error,
		success: colors.success,
		warning: colors.warning,
		info: colors.textPrimaryLight,
	}[shown?.kind ?? "info"];
	// Los renglones que empiezan con «•» (errores de un formulario) se muestran como lista.
	const items = (shown?.detail ?? shown?.text ?? "").split("\n").map((line) => line.replace(/^•\s*/, "").trim()).filter(Boolean);
	const list = items.length > 1;

	// Dentro de una hoja inferior el aviso no va sobre la barra (taparía la lista): sale por encima de la hoja.
	const aboveSheet = useContext(AboveSheet);
	const bubble = useMemo(
		() =>
			shown && (
				<Animated.View
					pointerEvents={message ? "box-none" : "none"}
					style={[
						styles.slot,
						{ paddingHorizontal: aboveSheet ? Spacing.lg : inset, opacity: progress, transform: [{ translateY: progress.interpolate({ inputRange: [0, 1], outputRange: [HEIGHT, 0] }) }] },
					]}
				>
					<NoticeBar icon={ICONS[shown.kind]} accent={accent} text={shown.text} onPress={read} />
				</Animated.View>
			),
		// `read` se vuelve a crear en cada render, pero hace siempre lo mismo.
		// eslint-disable-next-line react-hooks/exhaustive-deps
		[shown, message, accent, inset, progress, aboveSheet],
	);
	useLayoutEffect(() => aboveSheet?.(bubble), [aboveSheet, bubble]);
	useLayoutEffect(() => () => aboveSheet?.(null), [aboveSheet]);

	return (
		// El margen negativo lo deja flotando sobre el contenido sin mover nada (y en Android sigue recibiendo el toque).
		<View style={[styles.full, shown && lifted && !aboveSheet && styles.lifted]} pointerEvents="box-none">
			{!aboveSheet && bubble}
			<View
				style={[
					{ backgroundColor: colors.backgroundLight },
					bar && [styles.bar, { borderTopColor: colors.borderLight, paddingBottom: insets.bottom + Spacing.sm }],
					style,
				]}
			>
				{bar ? <View style={styles.barContent}>{children}</View> : children}
			</View>
			<AnimatedModal
				visible={open && !!message}
				variant="sheet"
				onRequestClose={close}
			>
				<View style={[styles.sheet, { maxHeight: height * SHEET_MAX, backgroundColor: colors.surfaceLight }]}>
					<View style={styles.header}>
						<Ionicons name={ICONS[shown?.kind ?? "info"]} size={28} color={accent} />
						<Text style={[styles.title, { color: colors.textPrimaryLight }]}>
							{list ? `Revisa ${items.length} datos` : TITLES[shown?.kind ?? "info"]}
						</Text>
					</View>
					<ScrollView style={styles.scroll} contentContainerStyle={styles.items}>
						{list ? (
							items.map((item, i) => (
								<View key={i} style={[styles.item, { borderColor: colors.borderLight }]}>
									<View style={[styles.number, { borderColor: accent }]}>
										<Text style={[styles.numberText, { color: accent }]}>{i + 1}</Text>
									</View>
									<Text style={[styles.itemText, { color: colors.textPrimaryLight }]}>{item}</Text>
								</View>
							))
						) : (
							<Text style={[styles.body, { color: colors.textSecondaryLight }]}>{items[0]}</Text>
						)}
					</ScrollView>
					<SecondaryButton title="Cerrar" onPress={close} />
				</View>
			</AnimatedModal>
		</View>
	);
};

const NO_NOTICE: Notice = { message: null, show: () => {}, pin: () => {}, hide: () => {} };

const HostContext = createContext<(notice: Notice | null) => void>(() => {});

/** Aviso al borde inferior de la pantalla, para formularios sin barra fija. Va una vez, en la raíz de la app. */
export const NoticeHost = ({ children }: { children: React.ReactNode }) => {
	const insets = useSafeAreaInsets();
	const [notice, setNotice] = useState<Notice | null>(null);
	return (
		<HostContext.Provider value={setNotice}>
			{children}
			<View style={[styles.bottom, { bottom: insets.bottom }]} pointerEvents="box-none">
				<StickyFooter notice={notice ?? NO_NOTICE} lifted={false} style={styles.clear}>
					{null}
				</StickyFooter>
			</View>
		</HostContext.Provider>
	);
};

/** Muestra `notice` en el borde inferior (en teléfono no dibuja nada en su sitio; en tablet y computadora sale ahí). */
export const BottomNotice = ({ notice }: { notice: Notice }) => {
	const setHost = useContext(HostContext);
	// Dentro de una hoja el borde de la pantalla queda tapado por ella: sale por encima de la hoja.
	const inSheet = !!useContext(AboveSheet);
	// En pantalla grande el borde queda lejos del botón y la tablet en «modo escritorio» lo tapa: sale junto al botón.
	const inPlace = useIsTablet() && !inSheet;
	useEffect(() => {
		if (notice.message) Keyboard.dismiss(); // con el teclado abierto quedaría tapado
		if (!inSheet) setHost(notice.message && !inPlace ? notice : null);
	}, [notice, setHost, inSheet, inPlace]);
	useEffect(() => () => setHost(null), [setHost]);
	if (inPlace) {
		// Sin mensaje no dibuja nada: no agrega separación entre el campo y el botón.
		return notice.message ? (
			<StickyFooter notice={notice} lifted={false} inset={0} style={styles.clear}>
				{null}
			</StickyFooter>
		) : null;
	}
	if (!inSheet) return null;
	return (
		// Fuera del flujo: no agrega separación dentro de la hoja.
		<View style={styles.bottom}>
			<StickyFooter notice={notice} lifted={false} style={styles.clear}>
				{null}
			</StickyFooter>
		</View>
	);
};

const styles = StyleSheet.create({
	full: { alignSelf: "stretch" },
	bottom: { position: "absolute", left: 0, right: 0 },
	clear: { backgroundColor: "transparent" },
	lifted: { marginTop: -(HEIGHT + Spacing.sm) },
	slot: { height: HEIGHT, marginBottom: Spacing.sm },
	bar: { paddingHorizontal: Spacing.md, paddingTop: Spacing.sm, borderTopWidth: StyleSheet.hairlineWidth },
	barContent: { width: "100%", maxWidth: MAX_WIDTH, alignSelf: "center", gap: Spacing.sm },
	sheet: { padding: Spacing.lg, gap: Spacing.md, borderTopLeftRadius: BorderRadius.xl, borderTopRightRadius: BorderRadius.xl },
	header: { flexDirection: "row", alignItems: "center", gap: Spacing.sm },
	title: { flex: 1, fontSize: FontSize.lg, fontWeight: FontWeight.bold },
	scroll: { flexGrow: 0, flexShrink: 1 },
	items: { gap: Spacing.sm },
	item: { flexDirection: "row", alignItems: "center", gap: Spacing.md, borderWidth: 1, borderRadius: BorderRadius.lg, padding: Spacing.md },
	number: { width: 24, height: 24, borderRadius: BorderRadius.full, borderWidth: 1, alignItems: "center", justifyContent: "center" },
	numberText: { fontSize: FontSize.sm, fontWeight: FontWeight.bold },
	itemText: { flex: 1, fontSize: FontSize.md },
	body: { fontSize: FontSize.md },
});
