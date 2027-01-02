import type { ReactNode } from "react";
import {
	StyleSheet,
	TouchableOpacity,
	View,
} from "react-native";
import { Text } from "@coco/shared/components/Typography";
import { Ionicons } from "@expo/vector-icons";
import { BorderRadius, FontSize, FontWeight, Spacing } from "@coco/shared/config/theme";
import { countOf } from "@coco/shared/utils/plural";

interface SectionItemProps {
	kind: "product" | "service";
	section: any;
	colors: any;
	/** Sin permiso de editar la fila no se toca y no hay menú. */
	onPress?: () => void;
	onOpenMenu?: (section: any) => void;
	/** El ≡ para ordenar, cuando la lista se puede ordenar. */
	handle?: ReactNode;
}

/** Fila de la lista de secciones: cómo se ve para el cliente se revisa en la vista previa. */
export const SectionItem = ({ kind, section, colors, onPress, onOpenMenu, handle }: SectionItemProps) => (
	<TouchableOpacity
		style={[styles.row, { backgroundColor: colors.surfaceLight, borderColor: colors.borderLight }]}
		onPress={onPress}
		disabled={!onPress}
		activeOpacity={0.7}
		accessibilityRole={onPress ? "button" : undefined}
	>
		{handle}
		<View style={styles.text}>
			<Text style={[styles.title, { color: colors.textPrimaryLight }]} numberOfLines={1}>
				{section.name}
			</Text>
			<Text style={[styles.detail, { color: colors.textSecondaryLight }]}>
				{countOf(section.products?.length ?? 0, kind === "service" ? "servicio" : "producto")}
				{section.isAvailable ? "" : " · Pausada"}
			</Text>
		</View>
		{onOpenMenu && (
			<TouchableOpacity
				style={styles.menu}
				onPress={() => onOpenMenu(section)}
				accessibilityLabel={`Opciones de ${section.name}`}
			>
				<Ionicons name="ellipsis-vertical" size={18} color={colors.textSecondaryLight} />
			</TouchableOpacity>
		)}
		{onPress && <Ionicons name="chevron-forward" size={20} color={colors.textSecondaryLight} />}
	</TouchableOpacity>
);

const styles = StyleSheet.create({
	row: {
		flexDirection: "row",
		alignItems: "center",
		gap: Spacing.sm,
		padding: Spacing.md,
		marginHorizontal: Spacing.md,
		marginTop: Spacing.sm,
		borderWidth: 1,
		borderRadius: BorderRadius.lg,
	},
	text: { flex: 1 },
	title: { fontSize: FontSize.lg, fontWeight: FontWeight.bold },
	detail: { fontSize: FontSize.sm },
	menu: { padding: Spacing.xs },
});
