import React, { useEffect, useRef, useState, type ComponentRef } from "react";
import { Pressable, ScrollView, StyleSheet, TouchableOpacity, View, useWindowDimensions } from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { useWindowInsets } from "@coco/shared/components/BottomInset";
import { BusinessImage } from "@coco/shared/components/BusinessImage";
import { Chip } from "@coco/shared/components/Chip";
import { FormGroupLabel } from "@coco/shared/components/FormHeadings";
import { GatedModal } from "@coco/shared/components/GatedModal";
import { SearchInput } from "@coco/shared/components/SearchInput";
import { SoftKeyboardAvoidingView } from "@coco/shared/components/SoftKeyboardAvoidingView";
import { Text } from "@coco/shared/components/Typography";
import { BorderRadius, FontSize, FontWeight, Spacing } from "@coco/shared/config/theme";
import type { Business } from "@coco/shared/core/entities";
import { selectScopeKey, useAddressStore } from "@coco/shared/hooks/useAddresses";
import { useCatalogs } from "@coco/shared/hooks/supabase/useCatalogs";
import { useIsTablet } from "@coco/shared/hooks/useIsTablet";
import type { InputHandle } from "@coco/shared/hooks/useFormKeys";
import { useTheme } from "@coco/shared/hooks/useTheme";
import { plain } from "@coco/shared/utils/text";
import { useSupabaseContext } from "@coco/shared/providers/SupabaseContext";
import { fetchDirectory, useBusinessSearch } from "@/hooks/useBusinessDirectory";
import { useHomeSearch } from "@/hooks/useHomeSearch";

const PLACEHOLDER = "Buscar negocios, productos o servicios";
const MAX_BUSINESSES = 4;
const MAX_TERMS = 6;
const PANEL_MIN_WIDTH = 560;
// Como los demás paneles de la barra (HeaderMenu).
const PANEL_MAX_HEIGHT = 560;
const EDGE = 8;

interface Props {
	/** Se eligió un negocio de las sugerencias. */
	onBusiness: (businessId: string) => void;
	/** Se envió una búsqueda o se eligió una categoría: los resultados salen en Inicio. */
	onResults?: () => void;
}

/** Lo escrito en gris y el resto resaltado, como en las sugerencias de un buscador. */
const Highlight = ({ text, term }: { text: string; term: string }) => {
	const { colors } = useTheme();
	const at = plain(text).indexOf(term);
	const typed = { color: colors.textSecondaryLight };
	return (
		<Text numberOfLines={1} style={[styles.name, { color: colors.textPrimaryLight }]}>
			{at < 0 ? text : [text.slice(0, at), <Text key="typed" style={[styles.name, typed]}>{text.slice(at, at + term.length)}</Text>, text.slice(at + term.length)]}
		</Text>
	);
};

const Row = ({ left, onPress, children }: { left: React.ReactNode; onPress: () => void; children: React.ReactNode }) => {
	const { colors } = useTheme();
	return (
		<TouchableOpacity style={styles.suggestion} onPress={onPress} accessibilityRole="button">
			<View style={styles.icon}>{left}</View>
			<View style={[styles.suggestionText, { borderColor: colors.borderLight }]}>{children}</View>
		</TouchableOpacity>
	);
};

/** Dónde quedó el campo que se tocó: el panel baja desde ahí. */
type Anchor = { x: number; y: number; width: number };

const SearchPanel = ({ anchor, onClose, onBusiness, onResults }: Props & { anchor: Anchor; onClose: () => void }) => {
	const { colors, isDark } = useTheme();
	const insets = useWindowInsets();
	const { width, height } = useWindowDimensions();
	const isTablet = useIsTablet();
	const input = useRef<InputHandle>(null);
	const { search, recent, directory, directoryScope, setSearch, setCategory, addRecent, clearRecent } = useHomeSearch();
	const supabase = useSupabaseContext();
	const scopeKey = useAddressStore(selectScopeKey);
	// Si se entró directo a otra pestaña, Inicio aún no los ha pedido.
	useEffect(() => {
		if (directoryScope !== scopeKey) void fetchDirectory(supabase, scopeKey);
	}, [supabase, scopeKey, directoryScope]);
	const { categoryLabel, categoryGroups } = useCatalogs();
	const [draft, setDraft] = useState(search);
	const [tab, setTab] = useState<string | null>(null);
	const term = plain(draft);
	const typing = term.length >= 2;
	const { matches, rank, searching } = useBusinessSearch(draft);

	// En Android el `autoFocus` dentro de un modal no siempre abre el teclado.
	useEffect(() => {
		const timer = setTimeout(() => input.current?.focus(), 150);
		return () => clearTimeout(timer);
	}, []);

	const found = typing
		? directory
				.filter((b) => plain(b.name).includes(term) || plain(categoryLabel(b.category)).includes(term) || rank.has(b.id))
				.sort((a, b) => Number(plain(b.name).includes(term)) - Number(plain(a.name).includes(term)) || (rank.get(a.id) ?? 1e9) - (rank.get(b.id) ?? 1e9))
		: [];
	// Los giros salen de la base, en su orden; aquí solo los que tienen algo que mostrar.
	const ordered = categoryGroups().flatMap((g) => g.categories.map((c) => c.id));
	const categoriesOf = (list: Business[]) => {
		const present = new Set(list.map((b) => b.category));
		return [...ordered.filter((id) => present.has(id)), ...[...present].filter((id) => !ordered.includes(id))];
	};
	const tabs = isTablet ? categoriesOf(found) : [];
	const active = tab && tabs.includes(tab) ? tab : null;
	const shown = active ? found.filter((b) => b.category === active) : found;
	// Los productos y secciones que coincidieron, sin repetir; primero los que contienen lo escrito.
	const terms = [...new Set(shown.flatMap((b) => matches.get(b.id) ?? []))]
		.sort((a, b) => Number(plain(b).includes(term)) - Number(plain(a).includes(term)))
		// En el panel de tablet y computadora caben menos sin tener que bajar.
		.slice(0, isTablet ? MAX_TERMS - 2 : MAX_TERMS);

	const results = (next: string, category: string | null) => {
		if (next) addRecent(next);
		setSearch(next);
		setCategory(category);
		onClose();
		onResults?.();
	};
	const submit = () => draft.trim() && results(draft.trim(), active);
	const lens = <Ionicons name="search" size={18} color={colors.textSecondaryLight} />;

	const panel = (
		<>
			<View style={styles.header}>
				{!isTablet && (
					<TouchableOpacity onPress={onClose} hitSlop={8} accessibilityRole="button" accessibilityLabel="Volver">
						<Ionicons name="arrow-back" size={24} color={colors.textPrimaryLight} />
					</TouchableOpacity>
				)}
				<View style={styles.flex}>
					<SearchInput ref={input} autoFocus value={draft} onChangeText={setDraft} onSearch={submit} onClear={() => setDraft("")} colors={colors} placeholder={PLACEHOLDER} />
				</View>
			</View>

			{tabs.length > 1 && (
				<ScrollView horizontal showsHorizontalScrollIndicator={false} style={styles.tabs} contentContainerStyle={styles.chips} keyboardShouldPersistTaps="handled">
					{[null, ...tabs].map((id) => (
						<Chip key={id ?? "all"} label={id ? categoryLabel(id) : "Todo"} active={id === active} activeColor={colors.textPrimaryLight} onPress={() => setTab(id)} />
					))}
				</ScrollView>
			)}

			<ScrollView
				style={styles.scroll}
				contentContainerStyle={{ paddingBottom: isTablet ? Spacing.md : Spacing.xl + insets.bottom }}
				keyboardShouldPersistTaps="handled"
				keyboardDismissMode="on-drag"
			>
				{typing ? (
					<>
						{shown.slice(0, isTablet ? MAX_BUSINESSES - 1 : MAX_BUSINESSES).map((b) => (
							<Row
								key={b.id}
								left={<BusinessImage uri={b.logoUrl} kind="logo" style={styles.logo} />}
								onPress={() => {
									onClose();
									onBusiness(b.id);
								}}
							>
								<Highlight text={b.name} term={term} />
								<Text numberOfLines={1} style={[styles.detail, { color: colors.textSecondaryLight }]}>
									{b.rating ? `★ ${b.rating.toFixed(1)} · ` : ""}
									{matches.has(b.id) ? `Tiene: ${matches.get(b.id)!.join(", ")}` : categoryLabel(b.category)}
								</Text>
							</Row>
						))}
						{terms.map((t) => (
							<Row key={t} left={lens} onPress={() => results(t, active)}>
								<Highlight text={t} term={term} />
							</Row>
						))}
						<Row left={lens} onPress={submit}>
							<Text numberOfLines={1} style={[styles.name, { color: colors.textPrimaryLight }]}>Buscar «{draft.trim()}»</Text>
						</Row>
						{!searching && shown.length === 0 && (
							<Text style={[styles.empty, { color: colors.textSecondaryLight }]}>No encontramos negocios con esa búsqueda.</Text>
						)}
					</>
				) : (
					<>
						{recent.length > 0 && (
							<View style={styles.block}>
								<View style={styles.blockTitle}>
									<FormGroupLabel>Recientes</FormGroupLabel>
									<TouchableOpacity onPress={clearRecent} hitSlop={8} accessibilityRole="button">
										<Text style={[styles.detail, { color: colors.textSecondaryLight }]}>Borrar</Text>
									</TouchableOpacity>
								</View>
								<View style={[styles.chips, styles.wrap]}>
									{recent.map((t) => (
										<Chip key={t} label={t} active={false} onPress={() => results(t, null)} />
									))}
								</View>
							</View>
						)}
						<View style={styles.block}>
							<FormGroupLabel>Categorías</FormGroupLabel>
						</View>
						{isTablet ? (
							<View style={[styles.chips, styles.wrap, styles.cloud]}>
								{categoriesOf(directory).map((id) => (
									<Chip key={id} label={categoryLabel(id)} active={false} onPress={() => results("", id)} />
								))}
							</View>
						) : (
							categoriesOf(directory).map((id) => (
								<TouchableOpacity key={id} style={[styles.category, { borderColor: colors.borderLight }]} onPress={() => results("", id)} accessibilityRole="button">
									<Text style={[styles.name, styles.flex, { color: colors.textPrimaryLight }]}>{categoryLabel(id)}</Text>
									<Ionicons name="chevron-forward" size={18} color={colors.textSecondaryLight} />
								</TouchableOpacity>
							))
						)}
					</>
				)}
			</ScrollView>
		</>
	);

	// Teléfono: una página. Tablet y computadora: un panel que baja sobre la pantalla.
	if (!isTablet) {
		return (
			<View style={[styles.flex, { backgroundColor: colors.backgroundLight, paddingTop: insets.top }]}>
				<SoftKeyboardAvoidingView style={styles.flex}>{panel}</SoftKeyboardAvoidingView>
			</View>
		);
	}
	// El campo del panel queda justo encima del que se tocó, y el panel baja desde él.
	const panelWidth = Math.min(Math.max(anchor.width + Spacing.lg * 2, PANEL_MIN_WIDTH), width - EDGE * 2);
	const left = Math.max(EDGE, Math.min(anchor.x - Spacing.lg, width - panelWidth - EDGE));
	const top = Math.max(EDGE, anchor.y - Spacing.sm);
	return (
		<View style={[styles.flex, { backgroundColor: `rgba(0,0,0,${isDark ? 0.65 : 0.45})` }]}>
			<Pressable style={StyleSheet.absoluteFill} onPress={onClose} accessibilityLabel="Cerrar búsqueda" />
			<View style={[styles.panel, { top, left, width: panelWidth, maxHeight: Math.min(PANEL_MAX_HEIGHT, height - top - Spacing.xl), backgroundColor: colors.backgroundLight, borderColor: colors.borderStrong }]}>{panel}</View>
		</View>
	);
};

/** El buscador de Inicio: se toca y abre la página (teléfono) o el panel (tablet y computadora) con sugerencias. */
export const HomeSearch = (props: Props) => {
	const { colors } = useTheme();
	const { search, setSearch } = useHomeSearch();
	const isTablet = useIsTablet();
	const { width } = useWindowDimensions();
	const box = useRef<ComponentRef<typeof View>>(null);
	const [anchor, setAnchor] = useState<Anchor | null>(null);
	const close = () => setAnchor(null);
	// Al girar o cambiar el tamaño el campo se mueve: se cierra en vez de quedar descuadrado.
	useEffect(() => setAnchor(null), [width]);
	// `measure` y no `measureInWindow` (ver HeaderMenu).
	const open = () => box.current?.measure((_x, _y, w, _h, x, y) => setAnchor({ x, y, width: w }));

	return (
		<>
			<View ref={box} collapsable={false}>
				<SearchInput value={search} onChangeText={setSearch} onClear={() => setSearch("")} onPress={open} colors={colors} placeholder={PLACEHOLDER} />
			</View>
			<GatedModal visible={!!anchor} transparent animationType="fade" statusBarTranslucent navigationBarTranslucent onRequestClose={close}>
				{/* Solo mientras está abierto: así cada apertura empieza con lo ya buscado. */}
				{anchor && <SearchPanel {...props} anchor={anchor} onClose={close} key={isTablet ? "tablet" : "phone"} />}
			</GatedModal>
		</>
	);
};

const styles = StyleSheet.create({
	flex: { flex: 1 },
	panel: { position: "absolute", borderWidth: 1, borderRadius: BorderRadius.lg, overflow: "hidden" },
	header: { flexDirection: "row", alignItems: "center", gap: Spacing.md, paddingHorizontal: Spacing.lg, paddingVertical: Spacing.sm },
	tabs: { flexGrow: 0, flexShrink: 0 },
	chips: { flexDirection: "row", gap: Spacing.sm, alignItems: "center", paddingHorizontal: Spacing.lg },
	wrap: { flexWrap: "wrap", paddingHorizontal: 0 },
	scroll: { flexShrink: 1, marginTop: Spacing.sm },
	suggestion: { flexDirection: "row", alignItems: "center", paddingLeft: Spacing.lg, gap: Spacing.md },
	icon: { width: 40, alignItems: "center" },
	logo: { width: 40, height: 40, borderRadius: 20 },
	suggestionText: { flex: 1, minHeight: 56, justifyContent: "center", borderBottomWidth: StyleSheet.hairlineWidth, paddingRight: Spacing.lg, paddingVertical: Spacing.sm },
	name: { fontSize: FontSize.md },
	detail: { fontSize: FontSize.sm },
	empty: { padding: Spacing.lg, fontSize: FontSize.sm, textAlign: "center" },
	cloud: { paddingHorizontal: Spacing.lg },
	block: { paddingHorizontal: Spacing.lg, paddingVertical: Spacing.sm, gap: Spacing.sm },
	blockTitle: { flexDirection: "row", justifyContent: "space-between", alignItems: "center" },
	category: { flexDirection: "row", alignItems: "center", marginHorizontal: Spacing.lg, minHeight: 52, borderBottomWidth: StyleSheet.hairlineWidth },
});
