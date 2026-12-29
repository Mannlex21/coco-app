import React, { ReactNode, createContext, useContext, type Ref } from "react";
import {
	ActivityIndicator,
	Image,
	Platform,
	Pressable,
	RefreshControl,
	ScrollView,
	StyleSheet,
	View,
	ViewStyle, ScrollViewProps, type ScrollViewInstance } from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { BusinessImage } from "@coco/shared/components/BusinessImage";
import { Text } from "@coco/shared/components/Typography";
import { NotificationBell, PrimaryButton, ScreenHeader, SearchInput, TabHeader } from "@coco/shared/components";
import { fuzzyMatches } from "@coco/shared/utils/fuzzy";
import { BorderRadius, FontSize, FontWeight, Spacing } from "@coco/shared/config/theme";
import { useTheme } from "@coco/shared/hooks/useTheme";
import { PAGE, PageColumn, PageTitle } from "@coco/shared/components/WideLayout";
import { useIsTablet, useIsWide } from "@coco/shared/hooks/useIsTablet";
import { initials } from "@/utils/format";
import type { Tone } from "@/utils/labels";

type IconName = React.ComponentProps<typeof Ionicons>["name"];

export const useToneColor = () => {
	const { colors } = useTheme();
	return (tone: Tone) =>
		({
			success: colors.success,
			warning: colors.warning,
			error: colors.error,
			info: colors.info,
			neutral: colors.textSecondaryLight,
		})[tone];
};

// ------------------------------------------------------------------ pantallas

/** Pantalla raíz de una pestaña: encabezado igual al de las otras apps (pantalla arriba, «Coco Admin» debajo) y contenido. */
export const TabScreen = ({
	title,
	label,
	right,
	onBack,
	children,
}: {
	title: string;
	/** Flecha a la izquierda del título (dentro de una sección de una cuadrícula). */
	onBack?: () => void;
	/** Línea pequeña de arriba si no es el nombre de la pantalla (p. ej. el saludo). */
	label?: string;
	right?: ReactNode;
	children: ReactNode;
}) => {
	const { colors } = useTheme();
	const wide = useIsWide();
	return (
		<View style={[styles.flex, { backgroundColor: colors.backgroundLight }]}>
			<PageColumn max={PAGE.grid}>
				{/* En pantalla ancha saludo y campana están en la barra de arriba (TopNav). */}
				{wide ? (
					<PageTitle title={title} right={right} onBack={onBack} />
				) : (
					<TabHeader
						label={label ?? title}
						onBack={onBack}
						title="Coco Admin"
						right={
							<>
								{right}
								<NotificationBell />
							</>
						}
					/>
				)}
				{children}
			</PageColumn>
		</View>
	);
};

/** Pantalla secundaria (se abre encima de las pestañas) con flecha de regreso. */
export const StackScreen = ({
	title,
	onBack,
	right,
	children,
}: {
	title: string;
	onBack: () => void;
	right?: ReactNode;
	children: ReactNode;
}) => {
	const { colors } = useTheme();
	// Sin barra de pestañas: solo hay que librar la barra de navegación del sistema.
	const { bottom } = useSafeAreaInsets();
	const wide = useIsWide();
	return (
		<View style={[styles.flex, { backgroundColor: colors.backgroundLight, paddingBottom: bottom }]}>
			{/* En pantalla ancha, mismo ancho y título que las pestañas. */}
			<PageColumn max={PAGE.grid}>
				{wide ? <PageTitle title={title} right={right} onBack={onBack} /> : <ScreenHeader title={title} onBack={onBack} rightActions={right} />}
				{children}
			</PageColumn>
		</View>
	);
};

/** Contenido con scroll, pull-to-refresh y espacio para la barra flotante. */
export const Body = ({
	children,
	refreshing,
	onRefresh,
	bottomSpace = 24,
	scroll,
}: {
	children: ReactNode;
	refreshing?: boolean;
	onRefresh?: () => void;
	bottomSpace?: number;
	/** Props extra del scroll (el menú de «Más» conserva su posición). */
	scroll?: ScrollViewProps & { ref?: Ref<ScrollViewInstance> };
}) => {
	const { colors } = useTheme();
	return (
		<ScrollView
			{...scroll}
			style={styles.flex}
			contentContainerStyle={[styles.body, { paddingBottom: bottomSpace }]}
			showsVerticalScrollIndicator={false}
			keyboardShouldPersistTaps="handled"
			refreshControl={
				onRefresh ? (
					<RefreshControl
						refreshing={!!refreshing}
						onRefresh={onRefresh}
						tintColor={colors.textSecondaryLight}
						colors={[colors.textSecondaryLight]}
					/>
				) : undefined
			}
		>
			{children}
		</ScrollView>
	);
};

/** ¿Coincide la fila con lo escrito? Sin escribir nada, todas. */
export const matches = (query: string, ...texts: (string | null | undefined)[]) =>
	!query.trim() || fuzzyMatches(query, ...texts);

/** Buscador fijo de una lista larga. Con `count` de 8 o menos estorba y no sale. */
export const ListSearch = ({
	value,
	onChange,
	placeholder,
	count,
	top,
}: {
	value: string;
	onChange: (value: string) => void;
	placeholder: string;
	count?: number;
	/** Va justo bajo el título de la pantalla: se separa de él. */
	top?: boolean;
}) => {
	const { colors } = useTheme();
	if (count !== undefined && count <= 8 && !value) return null;
	return (
		<View style={[styles.listSearch, top && styles.listSearchTop]}>
			<SearchInput value={value} onChangeText={onChange} onClear={() => onChange("")} colors={colors} placeholder={placeholder} />
		</View>
	);
};

export const Loading = () => {
	const { colors } = useTheme();
	return (
		<View style={styles.center}>
			<ActivityIndicator color={colors.textSecondaryLight} />
		</View>
	);
};

export const ErrorState = ({ message, onRetry }: { message: string; onRetry: () => void }) => {
	const { colors } = useTheme();
	return (
		<View style={styles.center}>
			<Ionicons name="cloud-offline-outline" size={40} color={colors.textSecondaryLight} />
			<Text style={[styles.emptyTitle, { color: colors.textPrimaryLight }]}>
				No se pudo cargar
			</Text>
			<Text style={[styles.emptyText, { color: colors.textSecondaryLight }]}>{message}</Text>
			<View style={styles.retry}>
				<PrimaryButton title="Reintentar" onPress={onRetry} />
			</View>
		</View>
	);
};

export const Empty = ({ icon = "file-tray-outline", title, text }: { icon?: IconName; title: string; text?: string }) => {
	const { colors } = useTheme();
	return (
		<View style={styles.center}>
			<Ionicons name={icon} size={44} color={colors.textSecondaryLight} />
			<Text style={[styles.emptyTitle, { color: colors.textPrimaryLight }]}>{title}</Text>
			{!!text && <Text style={[styles.emptyText, { color: colors.textSecondaryLight }]}>{text}</Text>}
		</View>
	);
};

// ------------------------------------------------------------------ bloques

export const Card = ({ children, style }: { children: ReactNode; style?: ViewStyle }) => {
	const { colors } = useTheme();
	return (
		<View style={[styles.card, { borderColor: colors.borderLight, backgroundColor: colors.surfaceLight }, style]}>
			{children}
		</View>
	);
};

export const SectionTitle = ({ children, right }: { children: string; right?: ReactNode }) => {
	const { colors } = useTheme();
	return (
		<View style={styles.sectionRow}>
			<Text style={[styles.sectionTitle, { color: colors.textSecondaryLight }]}>{children}</Text>
			{right}
		</View>
	);
};

/** Estado como punto + texto (Sol 5), sin fondos de color. */
export const Badge = ({ label, tone = "neutral" }: { label: string; tone?: Tone }) => {
	const toneColor = useToneColor();
	const color = toneColor(tone);
	return (
		<View style={styles.badge}>
			<View style={[styles.dot, { backgroundColor: color }]} />
			<Text style={[styles.badgeText, { color }]}>{label}</Text>
		</View>
	);
};

export const StatTile = ({
	label,
	value,
	icon,
	hint,
	tone,
	onPress,
	style,
}: {
	label: string;
	value: string;
	icon: IconName;
	hint?: string;
	tone?: Tone;
	onPress?: () => void;
	/** Para cambiar cuántas caben por renglón (por defecto, dos). */
	style?: ViewStyle;
}) => {
	const { colors } = useTheme();
	const toneColor = useToneColor();
	// En tablet y computadora las tarjetas son angostas para el texto grande: se deja bajar en vez de cortar.
	const isTablet = useIsTablet();
	return (
		<Pressable
			onPress={onPress}
			disabled={!onPress}
			style={[styles.tile, { borderColor: colors.borderLight, backgroundColor: colors.surfaceLight }, style]}
		>
			<View style={styles.tileBody}>
				<View style={[styles.tileHead, isTablet && styles.tileHeadWrap]}>
					<Ionicons name={icon} size={22} color={tone ? toneColor(tone) : colors.textSecondaryLight} />
					<Text style={[styles.tileValue, isTablet && styles.tileValueSmall, { color: colors.textPrimaryLight }]} numberOfLines={1} adjustsFontSizeToFit>
						{value}
					</Text>
				</View>
				<Text style={[styles.tileLabel, { color: colors.textSecondaryLight }]} numberOfLines={isTablet ? 2 : 1}>
					{label}
				</Text>
				{!!hint && (
					<Text style={[styles.tileHint, { color: colors.textSecondaryLight }]} numberOfLines={1}>
						{hint}
					</Text>
				)}
			</View>
			{/* Tarjeta que se toca: siempre con su «>» centrado. */}
			{!!onPress && <Ionicons name="chevron-forward" size={18} color={colors.textSecondaryLight} />}
		</Pressable>
	);
};

export const Avatar = ({
	name,
	uri,
	size = 44,
	business,
}: {
	name: string | null;
	uri?: string | null;
	size?: number;
	/** Es el logo de un negocio: sin imagen se ve la de Coco por defecto, en lugar de las iniciales. */
	business?: boolean;
}) => {
	const { colors } = useTheme();
	return (
		<View
			style={[
				styles.avatar,
				{ width: size, height: size, borderRadius: size / 2, backgroundColor: colors.inputBg },
			]}
		>
			{business ? (
				<BusinessImage kind="logo" uri={uri} style={styles.avatarImg} />
			) : uri ? (
				<Image source={{ uri }} style={styles.avatarImg} />
			) : (
				<Text style={[styles.avatarText, { color: colors.textSecondaryLight, fontSize: size / 3 }]}>
					{initials(name)}
				</Text>
			)}
		</View>
	);
};

/** Fila de lista: avatar/ícono a la izquierda, texto en medio y contenido a la derecha. */
export const Row = ({
	title,
	subtitle,
	meta,
	leading,
	right,
	onPress,
	last,
}: {
	title: string;
	subtitle?: string;
	meta?: ReactNode;
	leading?: ReactNode;
	right?: ReactNode;
	onPress?: () => void;
	last?: boolean;
}) => {
	const { colors } = useTheme();
	return (
		<Pressable
			onPress={onPress}
			disabled={!onPress}
			style={({ pressed }) => [
				styles.row,
				{ borderBottomColor: colors.borderLight, borderBottomWidth: last ? 0 : StyleSheet.hairlineWidth },
				pressed && { backgroundColor: colors.inputBg },
			]}
		>
			{leading}
			<View style={styles.rowText}>
				<Text style={[styles.rowTitle, { color: colors.textPrimaryLight }]} numberOfLines={1}>
					{title}
				</Text>
				{!!subtitle && (
					<Text style={[styles.rowSub, { color: colors.textSecondaryLight }]} numberOfLines={1}>
						{subtitle}
					</Text>
				)}
				{typeof meta === "string" ? (
					<Text style={[styles.rowSub, { color: colors.textSecondaryLight }]}>{meta}</Text>
				) : (
					meta
				)}
			</View>
			{right}
			{onPress && <Ionicons name="chevron-forward" size={18} color={colors.textSecondaryLight} />}
		</Pressable>
	);
};

/** Línea "etiqueta … valor" para los detalles. */
export const InfoLine = ({ label, value, strong }: { label: string; value: string; strong?: boolean }) => {
	const { colors } = useTheme();
	return (
		<View style={styles.infoLine}>
			<Text style={[styles.infoLabel, { color: colors.textSecondaryLight }]}>{label}</Text>
			<Text
				style={[
					styles.infoValue,
					{ color: colors.textPrimaryLight, fontWeight: strong ? FontWeight.bold : FontWeight.medium },
				]}
			>
				{value}
			</Text>
		</View>
	);
};

/** Filtros horizontales (una opción activa, subrayada como las pestañas Sol 5). */
export function FilterTabs<T extends string | null>({
	options,
	value,
	onChange,
	leading,
}: {
	options: { value: T; label: string; count?: number }[];
	value: T;
	onChange: (v: T) => void;
	/** Control fijo a la izquierda de las pestañas (p. ej. el menú de orden o el filtro), con la lista a su derecha. */
	leading?: ReactNode;
}) {
	const { colors } = useTheme();
	// En web la lista de abajo aplasta los filtros hasta ocultarlos; el teléfono nativo no se toca.
	const noShrink = (useIsTablet() || Platform.OS === "web") && styles.noShrink;
	const tabs = (
		<ScrollView
			horizontal
			showsHorizontalScrollIndicator={false}
			contentContainerStyle={styles.tabsRow}
			style={leading ? styles.tabsFlex : [styles.tabsWrap, noShrink, { borderBottomColor: colors.borderLight }]}
		>
			{options.map((o) => {
				const active = o.value === value;
				return (
					<Pressable
						key={String(o.value)}
						onPress={() => onChange(o.value)}
						style={[styles.tab, active && { borderBottomColor: colors.textPrimaryLight }]}
					>
						<Text
							style={[
								styles.tabText,
								{
									color: active ? colors.textPrimaryLight : colors.textSecondaryLight,
									fontWeight: active ? FontWeight.bold : FontWeight.medium,
								},
							]}
						>
							{o.label}
							{o.count ? `  ${o.count}` : ""}
						</Text>
					</Pressable>
				);
			})}
		</ScrollView>
	);
	if (!leading) return tabs;
	return (
		<View style={[styles.tabsWithTrailing, { borderBottomColor: colors.borderLight }]}>
			{leading}
			{tabs}
		</View>
	);
}

/** Botón con borde para acciones de una tarjeta (aprobar, suspender…). */
export const ActionButton = ({
	label,
	icon,
	tone = "neutral",
	onPress,
	disabled,
	filled,
	iconOnly,
}: {
	label: string;
	icon?: IconName;
	tone?: Tone;
	onPress: () => void;
	disabled?: boolean;
	filled?: boolean;
	/** Solo el icono (con `label` como etiqueta de accesibilidad): para cuando el texto no cabe junto a otro botón. */
	iconOnly?: boolean;
}) => {
	const { colors } = useTheme();
	const toneColor = useToneColor();
	const inBar = useContext(ActionBarContext);
	const color = tone === "neutral" ? colors.textPrimaryLight : toneColor(tone);
	return (
		<Pressable
			onPress={onPress}
			disabled={disabled}
			accessibilityRole="button"
			accessibilityLabel={label}
			style={({ pressed }) => [
				styles.action,
				inBar && !iconOnly && styles.flex,
				{
					borderColor: filled ? color : colors.borderStrong,
					backgroundColor: filled ? color : colors.surfaceLight,
					opacity: disabled ? 0.5 : pressed ? 0.75 : 1,
				},
			]}
		>
			{!!icon && <Ionicons name={icon} size={iconOnly ? 20 : 16} color={filled ? colors.textOnPrimary : color} />}
			{!iconOnly && (
				<Text numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.8} style={[styles.actionText, { color: filled ? colors.textOnPrimary : color }]}>
					{label}
				</Text>
			)}
		</Pressable>
	);
};

const ActionBarContext = createContext(false);

/** Fila única de acciones: los botones con texto se reparten el ancho; con 3 o más, usa etiquetas cortas o `iconOnly`. */
export const ActionBar = ({ children }: { children: ReactNode }) => (
	<ActionBarContext.Provider value>
		<View style={styles.actionBar}>{children}</View>
	</ActionBarContext.Provider>
);

const styles = StyleSheet.create({
	listSearch: { paddingHorizontal: Spacing.md, paddingBottom: Spacing.xs },
	listSearchTop: { paddingTop: Spacing.md },
	flex: { flex: 1 },
	tabHeader: {
		flexDirection: "row",
		alignItems: "center",
		paddingHorizontal: Spacing.md,
		paddingTop: Spacing.md,
		paddingBottom: Spacing.sm,
	},
	tabTitle: { fontSize: FontSize.hero, fontWeight: FontWeight.black },
	subtitle: { fontSize: FontSize.md, marginTop: 2 },
	body: { padding: Spacing.md, gap: Spacing.md },
	center: { flex: 1, alignItems: "center", justifyContent: "center", padding: Spacing.xl, gap: Spacing.sm },
	emptyTitle: { fontSize: FontSize.lg, fontWeight: FontWeight.bold, textAlign: "center" },
	emptyText: { fontSize: FontSize.md, textAlign: "center" },
	retry: { alignSelf: "stretch", marginTop: Spacing.sm },
	card: { borderWidth: 1, borderRadius: BorderRadius.lg, padding: Spacing.md, gap: Spacing.sm },
	sectionRow: { flexDirection: "row", alignItems: "center", justifyContent: "space-between" },
	sectionTitle: {
		fontSize: FontSize.sm,
		fontWeight: FontWeight.bold,
		textTransform: "uppercase",
		letterSpacing: 1,
	},
	badge: { flexDirection: "row", alignItems: "center", gap: 6 },
	dot: { width: 8, height: 8, borderRadius: 4 },
	badgeText: { fontSize: FontSize.sm, fontWeight: FontWeight.semibold },
	tile: {
		// Todas del mismo alto, tengan o no la línea de ayuda.
		minHeight: 112,
		flexGrow: 1,
		flexBasis: "46%",
		borderWidth: 1,
		borderRadius: BorderRadius.md,
		padding: Spacing.md,
		flexDirection: "row",
		alignItems: "center",
		gap: Spacing.sm,
	},
	tileBody: { flex: 1, gap: 2 },
	tileHead: { flexDirection: "row", alignItems: "center", gap: Spacing.sm, marginTop: Spacing.xs },
	tileHeadWrap: { flexWrap: "wrap" },
	tileValue: { flexShrink: 1, fontSize: FontSize.hero, fontWeight: FontWeight.black },
	// La web no encoge sola (adjustsFontSizeToFit): los importes largos se cortaban.
	tileValueSmall: { fontSize: FontSize.xxl },
	tileLabel: { fontSize: FontSize.md, fontWeight: FontWeight.medium },
	tileHint: { fontSize: FontSize.sm },
	avatar: { alignItems: "center", justifyContent: "center", overflow: "hidden" },
	avatarImg: { width: "100%", height: "100%" },
	avatarText: { fontWeight: FontWeight.bold },
	row: { flexDirection: "row", alignItems: "center", gap: Spacing.md, paddingVertical: Spacing.md },
	rowText: { flex: 1, gap: 2 },
	rowTitle: { fontSize: FontSize.lg, fontWeight: FontWeight.semibold },
	rowSub: { fontSize: FontSize.md },
	infoLine: { flexDirection: "row", justifyContent: "space-between", gap: Spacing.md },
	infoLabel: { fontSize: FontSize.md, flexShrink: 0 },
	infoValue: { fontSize: FontSize.md, flex: 1, textAlign: "right" },
	tabsFlex: { flex: 1 },
	tabsWithTrailing: { flexDirection: "row", alignItems: "stretch", borderBottomWidth: StyleSheet.hairlineWidth },
	tabsWrap: { flexGrow: 0, borderBottomWidth: StyleSheet.hairlineWidth },
	noShrink: { flexShrink: 0 },
	tabsRow: { paddingHorizontal: Spacing.md, gap: Spacing.lg },
	tab: { paddingVertical: Spacing.sm + 2, borderBottomWidth: 2, borderBottomColor: "transparent" },
	tabText: { fontSize: FontSize.md },
	action: {
		flexDirection: "row",
		alignItems: "center",
		justifyContent: "center",
		gap: 6,
		borderWidth: 1,
		borderRadius: BorderRadius.md,
		paddingVertical: 10,
		paddingHorizontal: Spacing.md,
		minHeight: 44,
	},
	actionText: { fontSize: FontSize.md, fontWeight: FontWeight.semibold },
	actionBar: { flexDirection: "row", gap: Spacing.sm },
});
