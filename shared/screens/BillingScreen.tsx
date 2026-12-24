import React, { useState } from "react";
import { RefreshControl, ScrollView, View } from "react-native";
import { BillingPanel } from "@coco/shared/components/BillingPanel";
import { DeliveryEarnings } from "@coco/shared/components/DeliveryEarnings";
import { SegmentedChoice } from "@coco/shared/components/SegmentedChoice";
import { LedgerList } from "@coco/shared/components/LedgerList";
import { ScreenHeader } from "@coco/shared/components/ScreenHeader";
import { FontSize, Spacing } from "@coco/shared/config/theme";
import { useTheme } from "@coco/shared/hooks/useTheme";

/** Cobros del repartidor: adeudo con Coco, lo que ganó por envío y sus movimientos con Coco. */
export const BillingScreen = ({ navigation }: any) => {
	const { colors } = useTheme();
	// Cada bloque muestra su propia carga, así que el gesto solo pide la recarga.
	const [refreshKey, setRefreshKey] = useState(0);
	const [payments, setPayments] = useState(0);
	const [view, setView] = useState<"deliveries" | "coco">("deliveries");
	return (
		<View style={{ flex: 1, backgroundColor: colors.backgroundLight }}>
			<ScreenHeader title="Mis cobros" onBack={() => navigation.goBack()} fontSizeTitle={FontSize.xl} />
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
				<SegmentedChoice
					value={view}
					onChange={setView}
					options={[
						{ value: "deliveries", label: "Envíos cobrados" },
						{ value: "coco", label: "Cuenta con Coco" },
					]}
				/>
				{view === "deliveries" ? <DeliveryEarnings refreshKey={refreshKey} /> : <LedgerList refreshKey={refreshKey + payments} />}
			</ScrollView>
		</View>
	);
};
