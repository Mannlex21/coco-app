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

export const OrderVolumeCard = () => {
	const { colors } = useTheme();
	const { deliveredMonth, cancelledMonth, monthChange } = useDashboardStats();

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
				Historial y Volumen
			</Text>
			<View style={styles.dataRow}>
				<Text
					style={[
						styles.dataLabel,
						{ color: colors.textSecondaryLight },
					]}
				>
					Completados
				</Text>
				<View style={styles.alignRight}>
					<Text
						style={[
							styles.dataValue,
							{ color: colors.textPrimaryLight },
						]}
					>
						{deliveredMonth}
					</Text>
					{monthChange !== null && (
						<Text
							style={[
								styles.percentage,
								{
									color:
										monthChange >= 0
											? colors.success
											: colors.error,
								},
							]}
						>
							{monthChange >= 0 ? "+" : ""}
							{monthChange}% vs mes ant.
						</Text>
					)}
				</View>
			</View>
			<View style={styles.dataRow}>
				<Text
					style={[
						styles.dataLabel,
						{ color: colors.textSecondaryLight },
					]}
				>
					Cancelados
				</Text>
				<Text style={[styles.dataValue, { color: colors.error }]}>
					{cancelledMonth}
				</Text>
			</View>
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
	dataRow: {
		flexDirection: "row",
		justifyContent: "space-between",
		alignItems: "center",
		paddingVertical: Spacing.sm,
	},
	dataLabel: {
		fontSize: FontSize.sm,
		fontWeight: FontWeight.medium,
	},
	dataValue: {
		fontSize: FontSize.md,
		fontWeight: FontWeight.semibold,
	},
	alignRight: {
		alignItems: "flex-end",
	},
	percentage: {
		fontSize: FontSize.xs,
		fontWeight: FontWeight.medium,
		marginTop: 2,
	},
});
