import { useEffect, useRef, type ComponentRef } from "react";
import { Animated, ScrollView, StyleSheet, TouchableOpacity, View } from "react-native";
import { Ionicons } from "@expo/vector-icons";
import Reanimated from "react-native-reanimated";
import { Text } from "@coco/shared/components/Typography";
import { FontSize, FontWeight, Spacing } from "@coco/shared/config/theme";
import { useTheme } from "@coco/shared/hooks/useTheme";

const TITLE_ROW = 48;
export const TABS_ROW_HEIGHT = 44;
/** Hueco opcional entre el nombre y las pestañas, donde la pantalla fija algo propio (el selector Productos / Servicios). */
export const PINNED_ROW_HEIGHT = 64;

/** Alto total de la barra fija (sin contar el inset superior): sirve para saber cuándo aparece y cuánto compensar al saltar a una categoría. */
export const STICKY_BAR_HEIGHT = TITLE_ROW + TABS_ROW_HEIGHT;

type BarAction = { icon: React.ComponentProps<typeof Ionicons>["name"]; label: string; onPress: () => void };

interface Props {
	name: string;
	topInset: number;
	/** 0 (oculta) a 1 (completa): sigue al scroll, así aparece y se va gradualmente según la dirección. */
	opacity: Animated.Value;
	/** La barra invisible no debe interceptar toques. */
	interactive: boolean;
	/** Nombres de las categorías (secciones) visibles, en orden. */
	titles: string[];
	/** Pestañas con un aviso (p. ej. falta elegir una opción obligatoria). */
	pending?: boolean[];
	/** Las pestañas ocupan su lugar sin verse: la pantalla aún muestra las suyas, que no han llegado a la barra. */
	tabsHidden?: boolean;
	/** Estilo animado de la fila de pestañas: la muestra al ritmo del scroll, sin esperar a `tabsHidden`. */
	tabsStyle?: React.ComponentProps<typeof Reanimated.View>["style"];
	/** Deja PINNED_ROW_HEIGHT libre bajo el nombre para lo que la pantalla fije ahí. */
	gap?: boolean;
	activeIndex: number;
	onSelect: (index: number) => void;
	onBack: () => void;
	/** Botón de la derecha (buscar, compartir). */
	action?: BarAction;
	/** Segundo botón, a la derecha de `action`. */
	extraAction?: BarAction;
}

/** Lista horizontal de pestañas; mantiene a la vista la activa. */
export const SectionTabs = ({ titles, pending, activeIndex, onSelect }: Pick<Props, "titles" | "pending" | "activeIndex" | "onSelect">) => {
	const { colors } = useTheme();
	const tabsRef = useRef<ComponentRef<typeof ScrollView>>(null);
	const tabX = useRef<Record<number, { x: number; width: number }>>({});
	const viewportW = useRef(0);

	// Mantiene a la vista la pestaña activa cuando cambia al hacer scroll.
	useEffect(() => {
		const t = tabX.current[activeIndex];
		if (t) tabsRef.current?.scrollTo({ x: Math.max(0, t.x - (viewportW.current - t.width) / 2), animated: true });
	}, [activeIndex]);

	return (
		<ScrollView
			ref={tabsRef}
			horizontal
			showsHorizontalScrollIndicator={false}
			onLayout={(e) => (viewportW.current = e.nativeEvent.layout.width)}
			style={{ height: TABS_ROW_HEIGHT, flexGrow: 0 }}
			contentContainerStyle={styles.tabs}
		>
			{titles.map((title, i) => {
				const active = i === activeIndex;
				return (
					<TouchableOpacity
						key={`${title}-${i}`}
						onPress={() => onSelect(i)}
						onLayout={(e) => (tabX.current[i] = e.nativeEvent.layout)}
						accessibilityRole="tab"
						accessibilityState={{ selected: active }}
						accessibilityLabel={pending?.[i] ? `${title}, falta elegir` : title}
						style={[styles.tab, active && { borderBottomColor: colors.textPrimaryLight }]}
					>
						<Text
							style={{
								fontSize: FontSize.md,
								fontWeight: active ? FontWeight.bold : FontWeight.medium,
								color: active ? colors.textPrimaryLight : colors.textSecondaryLight,
							}}
						>
							{title}
						</Text>
						{pending?.[i] && <View style={[styles.dot, { backgroundColor: colors.warning }]} />}
					</TouchableOpacity>
				);
			})}
		</ScrollView>
	);
};

/** Barra que reemplaza a la portada al hacer scroll: nombre (negocio o producto), una acción y las pestañas. */
export const StorefrontStickyBar = ({ name, topInset, opacity, interactive, titles, pending, tabsHidden, tabsStyle, gap, activeIndex, onSelect, onBack, action, extraAction }: Props) => {
	const { colors } = useTheme();
	const noTabs = tabsHidden || titles.length === 0;

	return (
		<Animated.View pointerEvents={interactive ? "box-none" : "none"} style={[styles.bar, { opacity }]}>
			{/* El fondo va por partes: con las pestañas ocultas solo tapa la fila del nombre. */}
			<View style={[{ paddingTop: topInset, backgroundColor: colors.backgroundLight, borderColor: colors.borderLight }, noTabs && !gap && styles.edge]}>
			<View style={styles.titleRow}>
				<TouchableOpacity onPress={onBack} hitSlop={10} accessibilityLabel="Volver" style={styles.side}>
					<Ionicons name="arrow-back" size={24} color={colors.textPrimaryLight} />
				</TouchableOpacity>
				{/* Mismo ancho a cada lado: el nombre queda centrado. */}
				{extraAction && <View style={styles.side} />}
				<Text numberOfLines={1} style={[styles.title, { color: colors.textPrimaryLight }]}>{name}</Text>
				{action ? (
					<TouchableOpacity onPress={action.onPress} hitSlop={10} accessibilityLabel={action.label} style={styles.side}>
						<Ionicons name={action.icon} size={24} color={colors.textPrimaryLight} />
					</TouchableOpacity>
				) : (
					<View style={styles.side} />
				)}
				{extraAction && (
					<TouchableOpacity onPress={extraAction.onPress} hitSlop={10} accessibilityLabel={extraAction.label} style={styles.side}>
						<Ionicons name={extraAction.icon} size={24} color={colors.textPrimaryLight} />
					</TouchableOpacity>
				)}
			</View>
			</View>
			{gap && <View pointerEvents="none" style={styles.gap} />}
			{titles.length > 0 && (
				<Reanimated.View
					pointerEvents={tabsHidden ? "none" : "auto"}
					style={[styles.edge, { opacity: tabsHidden ? 0 : 1, backgroundColor: colors.backgroundLight, borderColor: colors.borderLight }, tabsStyle]}
				>
					<SectionTabs titles={titles} pending={pending} activeIndex={activeIndex} onSelect={onSelect} />
				</Reanimated.View>
			)}
		</Animated.View>
	);
};

const styles = StyleSheet.create({
	bar: { position: "absolute", top: 0, left: 0, right: 0, zIndex: 10 },
	edge: { borderBottomWidth: StyleSheet.hairlineWidth },
	gap: { height: PINNED_ROW_HEIGHT },
	titleRow: { height: TITLE_ROW, flexDirection: "row", alignItems: "center", paddingHorizontal: Spacing.md },
	side: { width: 40, height: 40, alignItems: "center", justifyContent: "center" },
	title: { flex: 1, textAlign: "center", fontSize: FontSize.lg, fontWeight: FontWeight.bold },
	tabs: { paddingHorizontal: Spacing.md, gap: Spacing.lg },
	tab: { flexDirection: "row", alignItems: "center", gap: 5, borderBottomWidth: 3, borderBottomColor: "transparent" },
	dot: { width: 6, height: 6, borderRadius: 3 },
});
