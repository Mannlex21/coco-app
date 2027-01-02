import { Image, StyleSheet, TouchableOpacity, View } from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { Text } from "@coco/shared/components/Typography";
import { useTheme } from "@coco/shared/hooks/useTheme";
import {
	BorderRadius,
	FontSize,
	FontWeight,
	Spacing,
} from "@coco/shared/config/theme";
import { DragHandle, useDragReorder } from "@/screens/Catalog/components/DragReorder";

export interface LinkedItem {
	id: string;
	title: string;
	subtitle?: string;
	/** Miniatura opcional (p. ej. la foto de una variante). */
	imageUrl?: string;
}

interface Props {
	label: string;
	emptyText: string;
	addLabel: string;
	items: LinkedItem[];
	disabled?: boolean;
	/** Desactiva solo el botón de agregar (p. ej. al llegar al máximo). */
	addDisabled?: boolean;
	onAdd: () => void;
	/** Recibe los ids en el orden nuevo, al soltar una fila. */
	onReorder: (orderedIds: string[]) => void;
	// Quita el ítem de la lista (no lo borra del catálogo).
	onRemove: (id: string) => void;
	onPressItem?: (id: string) => void;
}

// Lista de ítems de un nivel inferior (productos de una sección, grupos de un producto, modificadores
// de un grupo): se agregan con «Agregar», se ordenan arrastrando ≡ y se quitan sin borrarlos del catálogo.
export const LinkedItemsField = ({
	label,
	emptyText,
	addLabel,
	items,
	disabled,
	addDisabled,
	onAdd,
	onReorder,
	onRemove,
	onPressItem,
}: Props) => {
	const { colors } = useTheme();
	const drag = useDragReorder(items.map((item) => item.id), 1, onReorder);
	return (
		<View style={styles.container}>
			<Text style={[styles.label, { color: colors.textPrimaryLight }]}>
				{label}
				{items.length > 0 ? ` (${items.length})` : ""}
			</Text>

			<View
				style={[
					styles.card,
					{
						backgroundColor: colors.surfaceLight,
						borderColor: colors.borderLight,
					},
				]}
			>
				{items.length === 0 ? (
					<Text
						style={[styles.empty, { color: colors.textSecondaryLight }]}
					>
						{emptyText}
					</Text>
				) : (
					items.map((item, i) => (
						<View
							key={item.id}
							onLayout={drag.onLayout(i)}
							style={[
								styles.row,
								drag.offset(i),
								drag.dragging === i && [styles.dragging, { backgroundColor: colors.inputBg }],
								i > 0 && {
									borderTopWidth: StyleSheet.hairlineWidth,
									borderTopColor: colors.borderLight,
								},
							]}
						>
							{items.length > 1 && !disabled && (
								<DragHandle color={colors.textSecondaryLight} label={`Mover ${item.title}`} onMove={drag.move(i)} onEnd={drag.drop} />
							)}
							{!!item.imageUrl && (
								<Image source={{ uri: item.imageUrl }} style={styles.thumb} resizeMode="cover" />
							)}
							<TouchableOpacity
								style={styles.info}
								activeOpacity={onPressItem ? 0.6 : 1}
								disabled={!onPressItem || disabled}
								onPress={() => onPressItem?.(item.id)}
							>
								<Text
									style={[styles.name, { color: colors.textPrimaryLight }]}
									numberOfLines={1}
								>
									{item.title}
								</Text>
								{!!item.subtitle && (
									<Text
										style={{
											color: colors.textSecondaryLight,
											fontSize: FontSize.sm,
										}}
										numberOfLines={1}
									>
										{item.subtitle}
									</Text>
								)}
							</TouchableOpacity>
							<TouchableOpacity
								onPress={() => onRemove(item.id)}
								disabled={disabled}
								hitSlop={10}
								accessibilityLabel={`Quitar ${item.title}`}
							>
								<Ionicons
									name="close-circle"
									size={22}
									color={colors.textSecondaryLight}
								/>
							</TouchableOpacity>
						</View>
					))
				)}
			</View>

			<View style={styles.actions}>
				<TouchableOpacity
					style={[
						styles.action,
						{ borderColor: colors.businessBg, backgroundColor: colors.businessBg },
						(addDisabled || disabled) && styles.actionDisabled,
					]}
					onPress={onAdd}
					disabled={disabled || addDisabled}
					activeOpacity={0.8}
				>
					<Ionicons name="add" size={20} color={colors.textOnPrimary} />
					<Text style={[styles.actionText, { color: colors.textOnPrimary }]}>{addLabel}</Text>
				</TouchableOpacity>
			</View>
		</View>
	);
};

const styles = StyleSheet.create({
	container: { gap: Spacing.sm, marginVertical: Spacing.sm },
	label: { fontSize: FontSize.md, fontWeight: FontWeight.bold },
	card: { borderWidth: 1, borderRadius: BorderRadius.md },
	empty: { padding: Spacing.md, fontSize: FontSize.sm },
	row: {
		flexDirection: "row",
		alignItems: "center",
		gap: Spacing.sm,
		paddingHorizontal: Spacing.md,
		paddingVertical: Spacing.sm,
	},
	info: { flex: 1, gap: 2 },
	dragging: { borderRadius: BorderRadius.md },
	name: { fontSize: FontSize.md, fontWeight: FontWeight.semibold },
	thumb: { width: 40, height: 40, borderRadius: BorderRadius.sm },
	actions: { flexDirection: "row", gap: Spacing.sm },
	action: {
		flex: 1,
		flexDirection: "row",
		alignItems: "center",
		justifyContent: "center",
		gap: Spacing.xs,
		height: 44,
		borderWidth: 1,
		borderRadius: BorderRadius.md,
	},
	actionDisabled: { opacity: 0.4 },
	actionText: { fontSize: FontSize.md, fontWeight: FontWeight.semibold },
});
