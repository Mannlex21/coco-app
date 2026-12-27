import { FlatList, StyleSheet, View } from "react-native";
import { Spacing } from "@coco/shared/config/theme";
import { useGridColumns } from "@coco/shared/hooks/useGridColumns";
import { ProductRow } from "./ProductRow";
import { ProductTile } from "./ProductTile";
import type { ProductGroupRow } from "./rows";
import type { CatalogProduct } from "./useBusinessCatalog";

const CAROUSEL_TILE_WIDTH = 170;

interface Props {
	group: ProductGroupRow;
	blockReason: (p: CatalogProduct) => string | null;
	inCart?: Record<string, number>;
	onOpen: (p: CatalogProduct) => void;
	/** Sin `onAdd` no hay controles de carrito (vista previa). */
	onAdd?: (p: CatalogProduct) => void;
	onStepUp?: (p: CatalogProduct) => void;
	onStepDown?: (p: CatalogProduct) => void;
	/** Columnas de la cuadrícula cuando no ocupa toda la pantalla. */
	columns?: number;
}

/** Productos de una sección en cuadrícula, carrusel (una fila que se desliza) o lista en columnas (tablet). */
export const ProductGroup = ({ group, blockReason, inCart, onOpen, onAdd, onStepUp, onStepDown, columns: fixed }: Props) => {
	const auto = useGridColumns(2);
	const columns = fixed ?? auto;
	const tile = (p: CatalogProduct) => (
		<ProductTile
			big={group.layout === "big"}
			product={p}
			blocked={blockReason(p)}
			quantity={inCart?.[p.id] ?? 0}
			onOpen={() => onOpen(p)}
			onAdd={onAdd && (() => onAdd(p))}
			onStepUp={onStepUp && (() => onStepUp(p))}
			onStepDown={onStepDown && (() => onStepDown(p))}
		/>
	);

	if (group.layout === "list") {
		return (
			<View style={[styles.gridWrap, styles.listWrap]}>
				{group.products.map((p) => (
					<View key={p.id} style={[styles.gridCell, styles.listCell]}>
						<ProductRow
							inCell
							product={p}
							blocked={blockReason(p)}
							quantity={inCart?.[p.id] ?? 0}
							onOpen={() => onOpen(p)}
							onAdd={onAdd && (() => onAdd(p))}
							onStepUp={onStepUp && (() => onStepUp(p))}
							onStepDown={onStepDown && (() => onStepDown(p))}
						/>
					</View>
				))}
			</View>
		);
	}

	if (group.layout === "carousel") {
		return (
			<FlatList
				horizontal
				data={group.products}
				keyExtractor={(p) => p.id}
				showsHorizontalScrollIndicator={false}
				contentContainerStyle={styles.carousel}
				renderItem={({ item }) => <View style={styles.carouselTile}>{tile(item)}</View>}
			/>
		);
	}
	return (
		<View style={styles.gridWrap}>
			{group.products.map((p) => (
				<View key={p.id} style={[styles.gridCell, { width: `${100 / (group.layout === "big" ? Math.max(1, columns - 1) : columns)}%` }]}>
					{tile(p)}
				</View>
			))}
		</View>
	);
};

const styles = StyleSheet.create({
	carousel: { paddingHorizontal: Spacing.lg, gap: Spacing.md, paddingVertical: Spacing.sm },
	carouselTile: { width: CAROUSEL_TILE_WIDTH },
	gridWrap: { flexDirection: "row", flexWrap: "wrap", paddingHorizontal: Spacing.lg - Spacing.xs, paddingVertical: Spacing.sm },
	gridCell: { padding: Spacing.xs },
	listWrap: { paddingVertical: 0 },
	listCell: { width: "50%" },
});
