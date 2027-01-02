import { ComponentRef, Fragment, ReactElement, useMemo, useRef } from "react";
import { ScrollView, StyleProp, StyleSheet, View, ViewStyle, type RefreshControlProps } from "react-native";
import { Text } from "@coco/shared/components/Typography";
import { AlphaIndex } from "@coco/shared/components/AlphaIndex";
import { FontSize, FontWeight, Spacing } from "@coco/shared/config/theme";
import { useTheme } from "@coco/shared/hooks/useTheme";
import { ALPHA_INDEX_MIN_ITEMS, groupByInitial, sortByName } from "@coco/shared/utils/alphaIndex";

interface Props<T> {
	items: T[];
	getName: (item: T) => string;
	getKey: (item: T) => string;
	renderItem: (item: T) => ReactElement;
	/** Elementos por renglón (cuadrícula). */
	columns?: number;
	/** Estilo del renglón cuando hay varias columnas. */
	rowStyle?: StyleProp<ViewStyle>;
	contentContainerStyle?: StyleProp<ViewStyle>;
	refreshControl?: ReactElement<RefreshControlProps>;
	ListEmptyComponent?: ReactElement;
	/** Va arriba y se desplaza con la lista. */
	ListHeaderComponent?: ReactElement;
	/** Desde cuántos elementos aparece la tira de letras (por omisión `ALPHA_INDEX_MIN_ITEMS`). */
	minIndexItems?: number;
}

/**
 * Lista ordenada A–Z con encabezado fijo por inicial. Con muchos elementos (`ALPHA_INDEX_MIN_ITEMS`) suma una
 * tira de letras a la derecha para ir directo a una inicial. Con `columns` > 1 acomoda los elementos en renglones.
 *
 * Es un ScrollView (no una lista virtualizada): así la posición de cada inicial se mide de verdad y el salto cae
 * justo ahí. Son listas de administración de un negocio, de decenas o pocos cientos de elementos.
 */
export function AlphabeticalList<T>({ items, getName, getKey, renderItem, columns = 1, rowStyle, contentContainerStyle, refreshControl, ListEmptyComponent, ListHeaderComponent, minIndexItems = ALPHA_INDEX_MIN_ITEMS }: Props<T>) {
	const { colors } = useTheme();
	const scroll = useRef<ComponentRef<typeof ScrollView>>(null);
	const tops = useRef<Record<string, number>>({});

	const sections = useMemo(
		() =>
			groupByInitial(sortByName(items, getName), getName).map((g) => ({
				letter: g.letter,
				rows: Array.from({ length: Math.ceil(g.items.length / columns) }, (_, i) => g.items.slice(i * columns, (i + 1) * columns)),
			})),
		// eslint-disable-next-line react-hooks/exhaustive-deps
		[items, columns],
	);
	const showIndex = items.length >= minIndexItems;

	// Los encabezados son los hijos que se fijan arriba: su índice entre los hijos del ScrollView.
	const headerIndices: number[] = [];
	let child = ListHeaderComponent ? 1 : 0;
	for (const s of sections) {
		headerIndices.push(child);
		child += 1 + s.rows.length;
	}

	return (
		<View style={styles.flex}>
			<ScrollView
				ref={scroll}
				stickyHeaderIndices={headerIndices}
				contentContainerStyle={[contentContainerStyle, showIndex && styles.withIndex]}
				refreshControl={refreshControl}
				keyboardShouldPersistTaps="handled"
			>
				{ListHeaderComponent ? <View>{ListHeaderComponent}</View> : null}
				{sections.length === 0
					? ListEmptyComponent
					: sections.flatMap((s) => [
							<View
								key={`h-${s.letter}`}
								onLayout={(e) => {
									tops.current[s.letter] = e.nativeEvent.layout.y;
								}}
								style={[styles.header, { backgroundColor: colors.backgroundLight }]}
							>
								<Text style={[styles.headerText, { color: colors.textSecondaryLight }]}>{s.letter}</Text>
							</View>,
							...s.rows.map((row) =>
								columns > 1 ? (
									<View key={row.map(getKey).join("|")} style={[styles.row, rowStyle]}>
										{row.map((item) => (
											<Fragment key={getKey(item)}>{renderItem(item)}</Fragment>
										))}
									</View>
								) : (
									<Fragment key={getKey(row[0])}>{renderItem(row[0])}</Fragment>
								),
							),
						])}
			</ScrollView>
			{showIndex && <AlphaIndex letters={sections.map((s) => s.letter)} onSelect={(l) => scroll.current?.scrollTo({ y: tops.current[l] ?? 0, animated: false })} />}
		</View>
	);
}

const styles = StyleSheet.create({
	flex: { flex: 1 },
	withIndex: { paddingRight: 40 },
	header: { paddingVertical: Spacing.xs, paddingHorizontal: Spacing.xs },
	headerText: { fontSize: FontSize.sm, fontWeight: FontWeight.bold },
	row: { flexDirection: "row" },
});
