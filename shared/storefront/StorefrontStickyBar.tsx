import { useEffect, useRef, type ComponentRef } from "react";
import { Animated, ScrollView, StyleSheet, TouchableOpacity, View } from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { Text } from "@coco/shared/components/Typography";
import { FontSize, FontWeight, Spacing } from "@coco/shared/config/theme";
import { useTheme } from "@coco/shared/hooks/useTheme";

const TITLE_ROW = 48;
const TABS_ROW = 44;

/** Alto total de la barra fija (sin contar el inset superior): sirve para saber cuándo aparece y cuánto compensar al saltar a una categoría. */
export const STICKY_BAR_HEIGHT = TITLE_ROW + TABS_ROW;

interface Props {
	name: string;
	topInset: number;
	/** 0 (oculta) a 1 (completa): sigue al scroll, así aparece y se va gradualmente según la dirección. */
	opacity: Animated.Value;
	/** La barra invisible no debe interceptar toques. */
	interactive: boolean;
	/** Nombres de las categorías (secciones) visibles, en orden. */
	titles: string[];
	activeIndex: number;
	onSelect: (index: number) => void;
	onBack: () => void;
	onSearch: () => void;
}

/** Barra que reemplaza a la portada al hacer scroll: nombre del negocio, buscar y categorías en una lista horizontal. */
export const StorefrontStickyBar = ({ name, topInset, opacity, interactive, titles, activeIndex, onSelect, onBack, onSearch }: Props) => {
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
		<Animated.View pointerEvents={interactive ? "auto" : "none"} style={[styles.bar, { opacity, paddingTop: topInset, backgroundColor: colors.backgroundLight, borderColor: colors.borderLight }]}>
			<View style={styles.titleRow}>
				<TouchableOpacity onPress={onBack} hitSlop={10} accessibilityLabel="Volver" style={styles.side}>
					<Ionicons name="arrow-back" size={24} color={colors.textPrimaryLight} />
				</TouchableOpacity>
				<Text numberOfLines={1} style={[styles.title, { color: colors.textPrimaryLight }]}>{name}</Text>
				<TouchableOpacity onPress={onSearch} hitSlop={10} accessibilityLabel="Buscar en la tienda" style={styles.side}>
					<Ionicons name="search-outline" size={24} color={colors.textPrimaryLight} />
				</TouchableOpacity>
			</View>
			{titles.length > 0 && (
				<ScrollView
					ref={tabsRef}
					horizontal
					showsHorizontalScrollIndicator={false}
					onLayout={(e) => (viewportW.current = e.nativeEvent.layout.width)}
					style={{ height: TABS_ROW }}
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
							</TouchableOpacity>
						);
					})}
				</ScrollView>
			)}
		</Animated.View>
	);
};

const styles = StyleSheet.create({
	bar: { position: "absolute", top: 0, left: 0, right: 0, zIndex: 10, borderBottomWidth: StyleSheet.hairlineWidth },
	titleRow: { height: TITLE_ROW, flexDirection: "row", alignItems: "center", paddingHorizontal: Spacing.md },
	side: { width: 40, height: 40, alignItems: "center", justifyContent: "center" },
	title: { flex: 1, textAlign: "center", fontSize: FontSize.lg, fontWeight: FontWeight.bold },
	tabs: { paddingHorizontal: Spacing.md, gap: Spacing.lg },
	tab: { justifyContent: "center", borderBottomWidth: 3, borderBottomColor: "transparent" },
});
