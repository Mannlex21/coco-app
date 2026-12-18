import React from "react";
import {
	View,
	StyleSheet,
} from "react-native";
import { Text } from "@coco/shared/components/Typography";
import {
	FontSize,
	Spacing,
	FontWeight,
	BorderRadius,
} from "@coco/shared/config/theme";
import { useTheme } from "@coco/shared/hooks/useTheme";
import { useDashboardStats } from "@/hooks/useDashboardStats";

export const TopProductsCard = () => {
	const { colors } = useTheme();
	const { topProducts } = useDashboardStats();

	return (
		<View
			style={[
				styles.moduleContainer,
				{
					backgroundColor: colors.surfaceLight,
					borderColor: colors.borderLight,
				},
			]}
		>
			<Text
				style={[
					styles.sectionTitle,
					{ color: colors.textPrimaryLight },
				]}
			>
				Más vendidos
			</Text>
			{topProducts.length === 0 && (
				<Text style={{ color: colors.textSecondaryLight }}>
					Aún no hay ventas este mes
				</Text>
			)}
			{topProducts.map((item, index) => (
				<View key={item.name} style={styles.productRow}>
					<Text
						style={[
							styles.productRank,
							{ color: colors.businessBg },
						]}
					>
						{index + 1}
					</Text>
					<Text
						style={[
							styles.productName,
							{ color: colors.textPrimaryLight },
						]}
					>
						{item.name}
					</Text>
					<Text
						style={[
							styles.productCount,
							{ color: colors.textSecondaryLight },
						]}
					>
						{item.count} uds.
					</Text>
				</View>
			))}
		</View>
	);
};

const styles = StyleSheet.create({
	moduleContainer: {
		borderRadius: BorderRadius.lg,
		padding: Spacing.md,
		marginBottom: Spacing.md,
		borderWidth: StyleSheet.hairlineWidth,
	},
	sectionTitle: {
		fontSize: FontSize.md,
		fontWeight: FontWeight.bold,
		marginBottom: Spacing.md,
	},
	productRow: {
		flexDirection: "row",
		alignItems: "center",
		paddingVertical: Spacing.sm,
	},
	productRank: {
		fontSize: FontSize.sm,
		fontWeight: FontWeight.bold,
		width: 24,
	},
	productName: {
		fontSize: FontSize.sm,
		fontWeight: FontWeight.medium,
		flex: 1,
	},
	productCount: {
		fontSize: FontSize.sm,
	},
});
