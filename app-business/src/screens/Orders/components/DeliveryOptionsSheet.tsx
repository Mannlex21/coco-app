import { View, TouchableOpacity, StyleSheet } from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { AnimatedModal } from "@coco/shared/components/AnimatedModal";
import { SecondaryButton } from "@coco/shared/components/SecondaryButton";
import { Text } from "@coco/shared/components/Typography";
import { useTheme } from "@coco/shared/hooks/useTheme";
import {
	BorderRadius,
	FontSize,
	FontWeight,
	Spacing,
} from "@coco/shared/config/theme";

export interface DeliveryOption {
	id: string;
	icon: React.ComponentProps<typeof Ionicons>["name"];
	label: string;
	description: string;
	onSelect: () => void;
}

interface Props {
	visible: boolean;
	options: DeliveryOption[];
	title?: string;
	onClose: () => void;
}

/** Hoja desde abajo con las opciones de reparto de un pedido. */
export const DeliveryOptionsSheet = ({ visible, options, title = "¿Cómo se reparte este pedido?", onClose }: Props) => {
	const { colors } = useTheme();
	return (
		<AnimatedModal visible={visible} onRequestClose={onClose} variant="sheet">
			<View style={[styles.sheet, { backgroundColor: colors.surfaceLight }]}>
				<Text style={[styles.title, { color: colors.textPrimaryLight }]}>
					{title}
				</Text>
				{options.map((o) => (
					<TouchableOpacity
						key={o.id}
						style={[
							styles.option,
							{
								borderColor: colors.borderLight,
								backgroundColor: colors.backgroundLight,
							},
						]}
						onPress={() => {
							onClose();
							o.onSelect();
						}}
						activeOpacity={0.7}
					>
						<Ionicons name={o.icon} size={22} color={colors.businessBg} />
						<View style={{ flex: 1 }}>
							<Text
								style={{
									color: colors.textPrimaryLight,
									fontSize: FontSize.md,
									fontWeight: FontWeight.semibold,
								}}
							>
								{o.label}
							</Text>
							<Text
								style={{
									color: colors.textSecondaryLight,
									fontSize: FontSize.sm,
								}}
							>
								{o.description}
							</Text>
						</View>
					</TouchableOpacity>
				))}
				<SecondaryButton title="Cancelar" onPress={onClose} />
			</View>
		</AnimatedModal>
	);
};

const styles = StyleSheet.create({
	sheet: {
		borderTopLeftRadius: BorderRadius.xl,
		borderTopRightRadius: BorderRadius.xl,
		padding: Spacing.lg,
		gap: Spacing.sm,
	},
	title: {
		fontSize: FontSize.lg,
		fontWeight: FontWeight.bold,
		marginBottom: Spacing.xs,
	},
	option: {
		flexDirection: "row",
		alignItems: "center",
		gap: Spacing.md,
		borderWidth: 1,
		borderRadius: BorderRadius.md,
		padding: Spacing.md,
	},
});
