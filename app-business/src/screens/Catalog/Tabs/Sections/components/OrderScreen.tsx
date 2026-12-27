import { StyleSheet, TouchableOpacity, View } from "react-native";
import { GestureHandlerRootView } from "react-native-gesture-handler";
import DraggableFlatList, {
	ScaleDecorator,
} from "react-native-draggable-flatlist";
import { useNavigation } from "@react-navigation/native";
import { Ionicons } from "@expo/vector-icons";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { Text } from "@coco/shared/components/Typography";
import { ScreenHeader } from "@coco/shared/components";
import { useTheme } from "@coco/shared/hooks/useTheme";
import {
	BorderRadius,
	FontSize,
	FontWeight,
	Spacing,
} from "@coco/shared/config/theme";

export interface OrderItem {
	id: string;
	title: string;
	subtitle?: string;
}

interface OrderScreenProps {
	title: string;
	hint: string;
	emptyText: string;
	items: OrderItem[];
	// Recibe los ids en el orden nuevo.
	onReorder: (orderedIds: string[]) => void;
}

// Lista para reordenar arrastrando (mantener presionado). La usan Secciones y los productos de una sección.
export const OrderScreen = ({
	title,
	hint,
	emptyText,
	items,
	onReorder,
}: OrderScreenProps) => {
	const navigation = useNavigation<any>();
	const { colors } = useTheme();
	const insets = useSafeAreaInsets();

	return (
		<GestureHandlerRootView
			style={{ flex: 1, backgroundColor: colors.backgroundLight }}
		>
			<ScreenHeader
				title={title}
				onBack={() => navigation.goBack()}
				fontSizeTitle={FontSize.xl}
			/>
			<Text style={[styles.hint, { color: colors.textSecondaryLight }]}>
				{hint}
			</Text>

			<DraggableFlatList
				// Sin esto la lista crece con su contenido y lo último no se alcanza.
				containerStyle={{ flex: 1 }}
				data={items}
				keyExtractor={(item) => item.id}
				onDragEnd={({ data }) => onReorder(data.map((i) => i.id))}
				contentContainerStyle={{
					paddingHorizontal: Spacing.md,
					paddingBottom: insets.bottom + Spacing.xl,
				}}
				ListEmptyComponent={
					<Text
						style={[styles.empty, { color: colors.textSecondaryLight }]}
					>
						{emptyText}
					</Text>
				}
				renderItem={({ item, drag, isActive }) => (
					<ScaleDecorator>
						<TouchableOpacity
							activeOpacity={0.8}
							onLongPress={drag}
							delayLongPress={150}
							disabled={isActive}
							style={[
								styles.row,
								{
									backgroundColor: colors.surfaceLight,
									borderColor: colors.borderLight,
								},
							]}
						>
							<Ionicons
								name="reorder-three"
								size={26}
								color={colors.textSecondaryLight}
							/>
							<View style={styles.info}>
								<Text
									style={[
										styles.name,
										{ color: colors.textPrimaryLight },
									]}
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
									>
										{item.subtitle}
									</Text>
								)}
							</View>
						</TouchableOpacity>
					</ScaleDecorator>
				)}
			/>
		</GestureHandlerRootView>
	);
};

const styles = StyleSheet.create({
	hint: {
		fontSize: FontSize.sm,
		paddingHorizontal: Spacing.md,
		paddingVertical: Spacing.md,
	},
	empty: { textAlign: "center", marginTop: Spacing.xl },
	row: {
		flexDirection: "row",
		alignItems: "center",
		gap: Spacing.md,
		padding: Spacing.md,
		marginBottom: Spacing.sm,
		borderWidth: 1,
		borderRadius: BorderRadius.md,
	},
	info: { flex: 1, gap: 2 },
	name: { fontSize: FontSize.md, fontWeight: FontWeight.semibold },
});
