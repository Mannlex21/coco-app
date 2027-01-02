import React from "react";
import { View, TouchableOpacity, StyleSheet, ScrollView } from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { AnimatedModal } from "@coco/shared/components/AnimatedModal";
import { SecondaryButton } from "@coco/shared/components/SecondaryButton";
import { Text } from "@coco/shared/components/Typography";
import { BorderRadius, FontSize, FontWeight, Spacing } from "../config/theme";
import { useTheme } from "@coco/shared/hooks/useTheme";

export interface ContextMenuItem {
	label: string;
	icon: string | React.ReactNode; // Soporta un string (emojis) o un elemento React (Iconos)
	textColor?: string;
	iconBg?: string;
	onPress: () => void;
}

interface CustomContextMenuProps {
	visible: boolean;
	onClose: () => void;
	title: string;
	subtitle?: string;
	items: ContextMenuItem[];
}

export const CustomContextMenu = ({
	visible,
	onClose,
	title,
	subtitle,
	items,
}: CustomContextMenuProps) => {
	const { colors } = useTheme();

	return (
		<AnimatedModal visible={visible} onRequestClose={onClose} variant="sheet">
			<View style={[styles.container, { backgroundColor: colors.surfaceLight }]}>
							<View style={styles.menuHeader}>
								<View style={styles.titleRow}>
								<Text
									style={[
										styles.titleText,
										{ color: colors.textPrimaryLight },
									]}
									numberOfLines={1}
								>
									{title}
								</Text>
								<TouchableOpacity onPress={onClose} hitSlop={10} accessibilityLabel="Cerrar">
									<Ionicons name="close" size={24} color={colors.textSecondaryLight} />
								</TouchableOpacity>
								</View>
								{subtitle ? (
									<Text
										style={[
											styles.subtitleText,
											{
												color: colors.textSecondaryLight,
											},
										]}
										numberOfLines={1}
									>
										{subtitle}
									</Text>
								) : null}
							</View>

							{/* Mapeo dinámico de acciones */}
							<ScrollView style={styles.items} showsVerticalScrollIndicator={false}>
							{items.map((item, index) => (
								<TouchableOpacity
									key={index}
									style={[
										styles.menuItem,
										{
											borderBottomColor:
												colors.borderLight,
											borderBottomWidth:
												index === items.length - 1
													? 0
													: 0.5,
										},
									]}
									onPress={() => {
										onClose();
										setTimeout(item.onPress, 350);
									}}
									activeOpacity={0.7}
								>
									<View
										style={[
											styles.iconWrapper,
											{
												backgroundColor:
													item.iconBg ??
													colors.backgroundLight,
											},
										]}
									>
										{typeof item.icon === "string" ? (
											<Text style={styles.icon}>
												{item.icon}
											</Text>
										) : (
											item.icon
										)}
									</View>
									<Text
										style={[
											styles.itemLabel,
											{
												color:
													item.textColor ??
													colors.textPrimaryLight,
											},
										]}
									>
										{item.label}
									</Text>
								</TouchableOpacity>
							))}
							</ScrollView>

				<SecondaryButton title="Cancelar" onPress={onClose} style={styles.cancelBtn} />
			</View>
		</AnimatedModal>
	);
};

const styles = StyleSheet.create({
	// Una lista larga se desplaza: el botón de cancelar no se esconde.
	container: { flexShrink: 1, padding: Spacing.lg },
	menuHeader: {
		paddingBottom: Spacing.md,
		marginBottom: Spacing.sm,
	},
	titleRow: {
		flexDirection: "row",
		alignItems: "center",
		justifyContent: "space-between",
		gap: Spacing.md,
	},
	titleText: {
		flex: 1,
		fontSize: FontSize.lg,
		fontWeight: FontWeight.bold,
	},
	items: {
		flexShrink: 1,
	},
	subtitleText: {
		fontSize: FontSize.sm,
		marginTop: 2,
	},
	menuItem: {
		flexDirection: "row",
		alignItems: "center",
		gap: Spacing.md,
		paddingVertical: Spacing.md,
		paddingHorizontal: Spacing.sm,
	},
	iconWrapper: {
		width: 32,
		height: 32,
		borderRadius: BorderRadius.md,
		justifyContent: "center",
		alignItems: "center",
	},
	icon: {
		fontSize: FontSize.md,
	},
	itemLabel: {
		fontSize: FontSize.md,
		fontWeight: FontWeight.medium,
	},
	cancelBtn: { marginTop: Spacing.lg },
});
