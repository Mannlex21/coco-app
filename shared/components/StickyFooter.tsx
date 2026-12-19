// Barra fija de un formulario con su aviso flotante (§7.5): el aviso sale desde detrás de la barra,
// ocupa una línea, se quita solo y al tocarlo se lee completo en una hoja de alto fijo.
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from "react";
import { Animated, Keyboard, ScrollView, StyleProp, StyleSheet, TouchableOpacity, View, ViewStyle } from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { AnimatedModal } from "@coco/shared/components/AnimatedModal";
import { SecondaryButton } from "@coco/shared/components/SecondaryButton";
import { Text } from "@coco/shared/components/Typography";
import { BorderRadius, FontSize, FontWeight, Spacing } from "@coco/shared/config/theme";
import { useTheme } from "@coco/shared/hooks/useTheme";

const SHOW_MS = 4000;
const HEIGHT = 48;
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
}

export const useNotice = () => {
	const [message, setMessage] = useState<Message | null>(null);
	const show = useCallback((kind: NoticeKind, text: string, detail?: string) => setMessage({ id: Date.now(), kind, text, detail }), []);
	const hide = useCallback(() => setMessage(null), []);
	return useMemo(() => ({ message, show, hide }), [message, show, hide]);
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

	useEffect(() => {
		if (!message) return;
		progress.setValue(0);
		Animated.timing(progress, { toValue: 1, duration: 200, useNativeDriver: true }).start();
	}, [message, progress]);

	// Al tocarlo baja rápido y luego sube la hoja con el texto completo.
	const read = () => Animated.timing(progress, { toValue: 0, duration: 110, useNativeDriver: true }).start(() => setOpen(true));

	// Mientras se lee en la hoja no se quita.
	useEffect(() => {
		if (!message || open) return;
		const timer = setTimeout(hide, SHOW_MS);
		return () => clearTimeout(timer);
	}, [message, open, hide]);

	const tone = {
		error: { bg: colors.error, fg: colors.textOnPrimary },
		success: { bg: colors.success, fg: colors.textOnPrimary },
		warning: { bg: colors.warningLight, fg: colors.textPrimaryLight },
		info: { bg: colors.textPrimaryLight, fg: colors.surfaceLight },
	}[message?.kind ?? "info"];

	return (
		// El margen negativo lo deja flotando sobre el contenido sin mover nada (y en Android sigue recibiendo el toque).
		<View style={[styles.full, message && lifted && styles.lifted]} pointerEvents="box-none">
			{message && (
				<Animated.View
					pointerEvents="box-none"
					style={[
						styles.slot,
						{ paddingHorizontal: inset, opacity: progress, transform: [{ translateY: progress.interpolate({ inputRange: [0, 1], outputRange: [HEIGHT, 0] }) }] },
					]}
				>
					<TouchableOpacity style={[styles.notice, { backgroundColor: tone.bg }]} onPress={read} activeOpacity={0.85} accessibilityRole="alert">
						<Ionicons name={ICONS[message.kind]} size={20} color={tone.fg} />
						<Text style={[styles.text, { color: tone.fg }]} numberOfLines={1}>
							{message.text}
						</Text>
					</TouchableOpacity>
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
				onRequestClose={() => {
					setOpen(false);
					hide();
				}}
			>
				<View style={[styles.sheet, { backgroundColor: colors.surfaceLight }]}>
					<ScrollView style={styles.flex}>
						<Text style={{ color: colors.textPrimaryLight, fontSize: FontSize.md }}>{message?.detail ?? message?.text}</Text>
					</ScrollView>
					<SecondaryButton
						title="Cerrar"
						onPress={() => {
							setOpen(false);
							hide();
						}}
					/>
				</View>
			</AnimatedModal>
		</View>
	);
};

const NO_NOTICE: Notice = { message: null, show: () => {}, hide: () => {} };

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
	notice: {
		flexDirection: "row",
		alignItems: "center",
		gap: Spacing.sm,
		height: HEIGHT,
		width: "100%",
		maxWidth: MAX_WIDTH,
		alignSelf: "center",
		paddingHorizontal: Spacing.md,
		borderRadius: BorderRadius.md,
		elevation: 4,
	},
	text: { flex: 1, fontSize: FontSize.md, fontWeight: FontWeight.semibold },
	flex: { flex: 1 },
	bar: { paddingHorizontal: Spacing.md, paddingTop: Spacing.sm, borderTopWidth: StyleSheet.hairlineWidth },
	barContent: { width: "100%", maxWidth: MAX_WIDTH, alignSelf: "center", gap: Spacing.sm },
	sheet: { height: SHEET_HEIGHT, padding: Spacing.lg, gap: Spacing.md, borderTopLeftRadius: BorderRadius.xl, borderTopRightRadius: BorderRadius.xl },
});
