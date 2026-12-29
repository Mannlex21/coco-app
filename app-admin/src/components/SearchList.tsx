import React from "react";
import { FlatList, RefreshControl, StyleSheet, View } from "react-native";
import { Spacing } from "@coco/shared/config/theme";
import { useTheme } from "@coco/shared/hooks/useTheme";
import type { usePagedList } from "@/hooks/useAdminData";
import { Card, Empty, ErrorState, ListSearch, Loading } from "@/components/ui";
import { useIsWide } from "@coco/shared/hooks/useIsTablet";

/** Buscador + lista paginada dentro de una tarjeta, reutilizada por Negocios, Usuarios y Pedidos. */
export function SearchList<T>({
	list,
	search,
	onSearch,
	placeholder,
	keyOf,
	renderRow,
	header,
	filter,
	emptyTitle,
	emptyText,
	bottomSpace,
}: {
	list: ReturnType<typeof usePagedList<T>>;
	search: string;
	onSearch: (s: string) => void;
	placeholder: string;
	keyOf: (item: T) => string;
	renderRow: (item: T, isLast: boolean) => React.ReactElement;
	header?: React.ReactNode;
	/** Botón de filtros, a la izquierda del buscador. */
	filter?: React.ReactNode;
	emptyTitle: string;
	emptyText?: string;
	bottomSpace: number;
}) {
	const { colors } = useTheme();
	const wide = useIsWide();
	return (
		<View style={styles.flex}>
			<View style={[styles.top, !!filter && styles.searchRow]}>
				{filter}
				<View style={!!filter && styles.flex}>
					<ListSearch value={search} onChange={onSearch} placeholder={placeholder} />
				</View>
			</View>
			{header}
			{list.loading ? (
				<Loading />
			) : list.error && list.items.length === 0 ? (
				<ErrorState message={list.error} onRetry={list.reload} />
			) : (
				<FlatList
					// Cambiar de columnas exige montar la lista de nuevo.
					key={wide ? 2 : 1}
					numColumns={wide ? 2 : 1}
					columnWrapperStyle={wide ? styles.columns : undefined}
					data={list.items}
					keyExtractor={keyOf}
					renderItem={({ item, index }) => {
						const card = <Card style={styles.cardRow}>{renderRow(item, index === list.items.length - 1)}</Card>;
						return wide ? <View style={styles.half}>{card}</View> : card;
					}}
					ItemSeparatorComponent={() => <View style={styles.sep} />}
					contentContainerStyle={[styles.list, { paddingBottom: bottomSpace }]}
					ListEmptyComponent={<Empty icon="search-outline" title={emptyTitle} text={emptyText} />}
					onEndReached={list.loadMore}
					onEndReachedThreshold={0.4}
					keyboardShouldPersistTaps="handled"
					refreshControl={
						<RefreshControl
							refreshing={list.refreshing}
							onRefresh={list.refresh}
							tintColor={colors.textSecondaryLight}
							colors={[colors.textSecondaryLight]}
						/>
					}
				/>
			)}
		</View>
	);
}

const styles = StyleSheet.create({
	flex: { flex: 1 },
	top: { paddingTop: Spacing.md },
	searchRow: { flexDirection: "row", alignItems: "center", paddingLeft: Spacing.md },
	list: { padding: Spacing.md },
	sep: { height: Spacing.sm },
	columns: { gap: Spacing.sm },
	half: { flex: 1, maxWidth: "49.5%" },
	// Todas del mismo alto (título, texto y una línea de etiquetas), tengan o no etiqueta.
	cardRow: { paddingVertical: 0, paddingHorizontal: Spacing.md, gap: 0, minHeight: 102, justifyContent: "center" },
});
