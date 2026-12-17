import { ScrollView, View } from "react-native";
import { useNavigation } from "@react-navigation/native";
import { NotificationBell, TabHeader } from "@coco/shared/components";
import { Spacing } from "@coco/shared/config/theme";
import { useTheme } from "@coco/shared/hooks/useTheme";
import { useTabBarClearance } from "@coco/shared/hooks/useTabBarClearance";
import { selectCurrentAddress, useAddressStore } from "@coco/shared/hooks/useAddresses";
import { useState } from "react";
import { AddressSheet } from "@/components/AddressSheet";
import { ErrandPanel } from "./ErrandPanel";

/** Pestaña «Mandados»: pedirle a un repartidor un encargo sin negocio de por medio. */
export const ErrandsScreen = () => {
	const { colors } = useTheme();
	const navigation = useNavigation<any>();
	const tabClearance = useTabBarClearance();
	const address = useAddressStore(selectCurrentAddress);
	const [addressOpen, setAddressOpen] = useState(false);

	return (
		<View style={{ flex: 1, backgroundColor: colors.backgroundLight }}>
			<TabHeader
				label="Mandados"
				title={address ? address.name : "Agregar dirección"}
				onTitlePress={() => (address ? setAddressOpen(true) : navigation.navigate("AddressForm", {}))}
				right={<NotificationBell />}
			/>
			<ScrollView contentContainerStyle={{ padding: Spacing.lg, paddingBottom: tabClearance }}>
				<ErrandPanel />
			</ScrollView>
			<AddressSheet visible={addressOpen} onClose={() => setAddressOpen(false)} />
		</View>
	);
};
