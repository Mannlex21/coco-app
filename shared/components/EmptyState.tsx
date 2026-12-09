import { FontSize, FontWeight, Spacing } from "@coco/shared/config/theme";
import { Ionicons } from "@expo/vector-icons";
import {
	StyleSheet,
	TouchableOpacity,
	View,
} from "react-native";
import { Text } from "@coco/shared/components/Typography";

// 1. Agregamos las nuevas props opcionales al tipado
interface EmptyStateProps {
	isFiltering: boolean;
	colors: any;
	title?: string;
	description?: string;
	/** Si se da, muestra un botón "Reintentar" (para fallos de red al cargar). */
	onRetry?: () => void;
}

export const EmptyState = ({
	isFiltering,
	colors,
	title,
	description,
	onRetry,
}: EmptyStateProps) => {
	// 2. Resolvemos los textos usando cortocircuitos (si no vienen props, usa el default)
	const displayTitle =
		title ??
		(isFiltering ? "No se encontraron resultados" : "No hay elementos");

	const displayDescription =
		description ??
		(isFiltering
			? "Intenta buscando con otras palabras clave."
			: "Presiona el botón '+' de abajo para crear tu primer elemento.");

	return (
		<View style={styles.emptyContainer}>
			<Ionicons
				name={isFiltering ? "search-outline" : "file-tray-outline"}
				size={48}
				color={colors.textSecondaryLight}
				style={styles.emptyIcon}
			/>
			<Text
				style={[styles.emptyTitle, { color: colors.textPrimaryLight }]}
			>
				{displayTitle}
			</Text>
			<Text
				style={[
					styles.emptySubtitle,
					{ color: colors.textSecondaryLight },
				]}
			>
				{displayDescription}
			</Text>
			{onRetry && (
				<TouchableOpacity
					style={[styles.retry, { borderColor: colors.textSecondaryLight }]}
					onPress={onRetry}
					activeOpacity={0.7}
					accessibilityRole="button"
				>
					<Ionicons name="refresh-outline" size={18} color={colors.textPrimaryLight} />
					<Text style={{ color: colors.textPrimaryLight, fontWeight: FontWeight.semibold }}>
						Reintentar
					</Text>
				</TouchableOpacity>
			)}
		</View>
	);
};

const styles = StyleSheet.create({
	emptyContainer: {
		alignItems: "center",
		justifyContent: "center",
		padding: Spacing.xl,
	},
	emptyIcon: {
		marginBottom: Spacing.md,
		opacity: 0.6,
	},
	emptyTitle: {
		fontSize: FontSize.lg,
		fontWeight: FontWeight.bold,
		marginBottom: Spacing.xs,
		textAlign: "center",
	},
	retry: {
		flexDirection: "row",
		alignItems: "center",
		gap: Spacing.xs,
		marginTop: Spacing.md,
		paddingVertical: Spacing.sm,
		paddingHorizontal: Spacing.lg,
		borderRadius: 999,
		borderWidth: 1,
	},
	emptySubtitle: {
		fontSize: FontSize.md,
		textAlign: "center",
		paddingHorizontal: Spacing.md,
	},
});
