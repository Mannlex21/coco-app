import React, { useState } from "react";
import { RefreshControl, ScrollView, View } from "react-native";
import { BillingPanel } from "@coco/shared/components/BillingPanel";
import { LedgerList } from "@coco/shared/components/LedgerList";
import { ScreenHeader } from "@coco/shared/components/ScreenHeader";
import { FontSize, Spacing } from "@coco/shared/config/theme";
import { useTheme } from "@coco/shared/hooks/useTheme";

/** Cuenta del repartidor con Coco: adeudo, pago y movimientos. */
export const BillingScreen = ({ navigation }: any) => {
	const { colors } = useTheme();
	// Cada bloque muestra su propia carga, así que el gesto solo pide la recarga.
	const [refreshKey, setRefreshKey] = useState(0);
	const [payments, setPayments] = useState(0);
	return (
		<View style={{ flex: 1, backgroundColor: colors.backgroundLight }}>
			<ScreenHeader title="Mi cuenta con Coco" onBack={() => navigation.goBack()} fontSizeTitle={FontSize.xl} />
			<ScrollView
				contentContainerStyle={{ flexGrow: 1, padding: Spacing.md, gap: Spacing.md }}
				keyboardShouldPersistTaps="handled"
				refreshControl={
					<RefreshControl
						refreshing={false}
						onRefresh={() => setRefreshKey((n) => n + 1)}
						colors={[colors.driverBg]}
						tintColor={colors.driverBg}
					/>
				}
			>
				<BillingPanel refreshKey={refreshKey} onPaid={() => setPayments((n) => n + 1)} />
				<LedgerList refreshKey={refreshKey + payments} />
			</ScrollView>
		</View>
	);
};
