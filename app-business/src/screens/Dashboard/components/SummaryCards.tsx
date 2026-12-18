import React from "react";
import {
	View,
	StyleSheet,
} from "react-native";
import { Text } from "@coco/shared/components/Typography";
import { Ionicons } from "@expo/vector-icons";
import {
	FontSize,
	Spacing,
	FontWeight,
	BorderRadius,
} from "@coco/shared/config/theme";
import { useTheme } from "@coco/shared/hooks/useTheme";
import { useDashboardStats } from "@/hooks/useDashboardStats";
import { formatMoney } from "@/screens/Orders/orderUi";

export const SummaryCards = () => {
	const { colors } = useTheme();
	const { salesToday, ordersToday, salesWeek, salesMonth, averageTicket } =
		useDashboardStats();

	return (
		<>
			<View style={styles.summaryRow}>
				<View
					style={[
						styles.summaryCard,
						{ backgroundColor: colors.surfaceLight, borderColor: colors.borderLight },
					]}
				>
					<Ionicons
						name="cash-outline"
						size={16}
						color={colors.textSecondaryLight}
						style={styles.iconMargin}
					/>
					<Text
						style={[
							styles.summaryTitle,
							{ color: colors.textSecondaryLight },
						]}
					>
						Ventas de hoy
					</Text>
					<Text
						style={[
							styles.summaryValue,
							{ color: colors.textPrimaryLight },
						]}
					>
						{formatMoney(salesToday)}
					</Text>
				</View>

				<View
					style={[
						styles.summaryCard,
						{ backgroundColor: colors.surfaceLight, borderColor: colors.borderLight },
					]}
				>
					<Ionicons
						name="receipt-outline"
						size={16}
						color={colors.textSecondaryLight}
						style={styles.iconMargin}
					/>
					<Text
						style={[
							styles.summaryTitle,
							{ color: colors.textSecondaryLight },
						]}
					>
						Pedidos de hoy
					</Text>
					<Text
						style={[
							styles.summaryValue,
							{ color: colors.textPrimaryLight },
						]}
					>
						{ordersToday}
					</Text>
				</View>
			</View>

			<View
				style={[
					styles.totalsCard,
					{ backgroundColor: colors.surfaceLight, borderColor: colors.borderLight },
				]}
			>
				<Text
					style={[
						styles.totalsTitle,
						{ color: colors.textPrimaryLight },
					]}
				>
					Ventas
				</Text>
				{[
					["Esta semana", formatMoney(salesWeek)],
					["Este mes", formatMoney(salesMonth)],
					["Ticket promedio (mes)", formatMoney(averageTicket)],
				].map(([label, value]) => (
					<View key={label} style={styles.totalsRow}>
						<Text
							style={[
								styles.totalsLabel,
								{ color: colors.textSecondaryLight },
							]}
						>
							{label}
						</Text>
						<Text
							style={[
								styles.totalsValue,
								{ color: colors.textPrimaryLight },
							]}
						>
							{value}
						</Text>
					</View>
				))}
			</View>
		</>
	);
};

const styles = StyleSheet.create({
	totalsCard: {
		borderRadius: BorderRadius.lg,
		padding: Spacing.md,
		marginBottom: Spacing.md,
		borderWidth: StyleSheet.hairlineWidth,
	},
	totalsTitle: {
		fontSize: FontSize.md,
		fontWeight: FontWeight.bold,
		marginBottom: Spacing.sm,
	},
	totalsRow: {
		flexDirection: "row",
		justifyContent: "space-between",
		alignItems: "center",
		paddingVertical: Spacing.sm,
	},
	totalsLabel: {
		fontSize: FontSize.sm,
		fontWeight: FontWeight.medium,
	},
	totalsValue: {
		fontSize: FontSize.md,
		fontWeight: FontWeight.semibold,
	},
	summaryRow: {
		flexDirection: "row",
		justifyContent: "space-between",
		marginBottom: Spacing.md,
		marginTop: Spacing.xs,
	},
	summaryCard: {
		flex: 0.48,
		borderRadius: BorderRadius.lg,
		padding: Spacing.md,
		borderWidth: StyleSheet.hairlineWidth,
	},
	iconMargin: {
		marginBottom: Spacing.xs,
	},
	summaryTitle: {
		fontSize: FontSize.xs,
		fontWeight: FontWeight.medium,
		marginBottom: 2,
	},
	summaryValue: {
		fontSize: FontSize.lg,
		fontWeight: FontWeight.bold,
	},
});
