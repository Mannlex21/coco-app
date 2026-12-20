// Barra fija de un formulario con su aviso flotante (§7.5): el aviso sale desde detrás de la barra,
// ocupa una línea, se quita solo y al tocarlo se lee completo en una hoja de alto fijo.
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from "react";
import { Animated, Keyboard, ScrollView, StyleProp, StyleSheet, TouchableOpacity, View, ViewStyle } from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { NoticeBar, NOTICE_HEIGHT } from "@coco/shared/components/NoticeBar";
import { AnimatedModal } from "@coco/shared/components/AnimatedModal";
import { SecondaryButton } from "@coco/shared/components/SecondaryButton";
import { Text } from "@coco/shared/components/Typography";
import { BorderRadius, FontSize, FontWeight, Spacing } from "@coco/shared/config/theme";
import { useTheme } from "@coco/shared/hooks/useTheme";

const SHOW_MS = 4000;
const HEIGHT = NOTICE_HEIGHT;
const SHEET_HEIGHT = 280;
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

	return (
		// El margen negativo lo deja flotando sobre el contenido sin mover nada (y en Android sigue recibiendo el toque).
		<View style={[styles.full, shown && lifted && styles.lifted]} pointerEvents="box-none">
			{shown && (
				<Animated.View
					pointerEvents={message ? "box-none" : "none"}
					style={[
						styles.slot,
						{ paddingHorizontal: inset, opacity: progress, transform: [{ translateY: progress.interpolate({ inputRange: [0, 1], outputRange: [HEIGHT, 0] }) }] },
					]}
				>
					<NoticeBar icon={ICONS[shown.kind]} accent={accent} text={shown.text} onPress={read} />
				</Animated.View>
			)}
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
				<View style={[styles.sheet, { backgroundColor: colors.surfaceLight }]}>
					<ScrollView style={styles.flex}>
						<Text style={{ color: colors.textPrimaryLight, fontSize: FontSize.md }}>{message?.detail ?? message?.text}</Text>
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

/** Muestra `notice` en el borde inferior (no dibuja nada en su sitio). */
export const BottomNotice = ({ notice }: { notice: Notice }) => {
	const setHost = useContext(HostContext);
	useEffect(() => {
		if (notice.message) Keyboard.dismiss(); // con el teclado abierto quedaría tapado
		setHost(notice.message ? notice : null);
	}, [notice, setHost]);
	useEffect(() => () => setHost(null), [setHost]);
	return null;
};

const styles = StyleSheet.create({
	full: { alignSelf: "stretch" },
	bottom: { position: "absolute", left: 0, right: 0 },
	clear: { backgroundColor: "transparent" },
	lifted: { marginTop: -(HEIGHT + Spacing.sm) },
	slot: { height: HEIGHT, marginBottom: Spacing.sm },
	flex: { flex: 1 },
	bar: { paddingHorizontal: Spacing.md, paddingTop: Spacing.sm, borderTopWidth: StyleSheet.hairlineWidth },
	barContent: { width: "100%", maxWidth: MAX_WIDTH, alignSelf: "center", gap: Spacing.sm },
	sheet: { height: SHEET_HEIGHT, padding: Spacing.lg, gap: Spacing.md, borderTopLeftRadius: BorderRadius.xl, borderTopRightRadius: BorderRadius.xl },
});
