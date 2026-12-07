import React from "react";
import { FlatList, RefreshControl, StyleSheet, View } from "react-native";
import { SearchInput } from "@coco/shared/components";
import { Spacing } from "@coco/shared/config/theme";
import { useTheme } from "@coco/shared/hooks/useTheme";
import type { usePagedList } from "@/hooks/useAdminData";
import { Card, Empty, ErrorState, Loading } from "@/components/ui";

/** Buscador + lista paginada dentro de una tarjeta, reutilizada por Negocios, Usuarios y Pedidos. */
export function SearchList<T>({
	list,
	search,
	onSearch,
	placeholder,
	keyOf,
	renderRow,
	header,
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
	emptyTitle: string;
	emptyText?: string;
	bottomSpace: number;
}) {
	const { colors } = useTheme();
	return (
		<View style={styles.flex}>
			<View style={styles.search}>
				<SearchInput
					value={search}
					onChangeText={onSearch}
					onClear={() => onSearch("")}
					colors={colors}
					placeholder={placeholder}
				/>
			</View>
			{header}
			{list.loading ? (
				<Loading />
			) : list.error && list.items.length === 0 ? (
				<ErrorState message={list.error} onRetry={list.reload} />
			) : (
				<FlatList
					data={list.items}
					keyExtractor={keyOf}
					renderItem={({ item, index }) => (
						<Card style={styles.cardRow}>{renderRow(item, index === list.items.length - 1)}</Card>
					)}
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
	search: { paddingHorizontal: Spacing.md, paddingBottom: Spacing.xs },
	list: { padding: Spacing.md },
	sep: { height: Spacing.sm },
	cardRow: { paddingVertical: 0, paddingHorizontal: Spacing.md, gap: 0 },
});
