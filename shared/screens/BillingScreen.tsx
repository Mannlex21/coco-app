import React from "react";
import { ScrollView, View } from "react-native";
import { BillingPanel } from "@coco/shared/components/BillingPanel";
import { ScreenHeader } from "@coco/shared/components/ScreenHeader";
import { FontSize, Spacing } from "@coco/shared/config/theme";
import { useTheme } from "@coco/shared/hooks/useTheme";

/** Cuenta del repartidor con Coco (comisión de mandados y fletes). */
export const BillingScreen = ({ navigation }: any) => {
	const { colors } = useTheme();
	return (
		<View style={{ flex: 1, backgroundColor: colors.backgroundLight }}>
			<ScreenHeader title="Mi cuenta con Coco" onBack={() => navigation.goBack()} fontSizeTitle={FontSize.xl} />
			<ScrollView contentContainerStyle={{ padding: Spacing.md }} keyboardShouldPersistTaps="handled">
				<BillingPanel />
			</ScrollView>
		</View>
	);
};
