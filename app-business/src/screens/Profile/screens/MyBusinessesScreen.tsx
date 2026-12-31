import { useState } from "react";
import { ScrollView, StyleSheet, View } from "react-native";
import { useNavigation } from "@react-navigation/native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { Text } from "@coco/shared/components/Typography";
import { ScreenHeader, SearchInput } from "@coco/shared/components";
import { FloatingSaveButton, useSaveButtonClearance } from "@coco/shared/components/FloatingSaveButton";
import { useTheme } from "@coco/shared/hooks/useTheme";
import { useAppStore } from "@coco/shared/hooks";
import { useBusiness } from "@coco/shared/hooks/supabase";
import { FontSize, Spacing } from "@coco/shared/config/theme";
import { useBusinessLimit } from "@/hooks/useBusinessLimit";
import { BusinessSelectorCard } from "@/screens/Profile/components/BusinessSelectorCard";

/** La lista completa de negocios, cuando en Perfil ya no caben. */
export const MyBusinessesScreen = () => {
	const { colors } = useTheme();
	const navigation = useNavigation<any>();
	const insets = useSafeAreaInsets();
	const clearance = useSaveButtonClearance();
	const isStaffMode = useAppStore((s) => s.accessMode === "staff");
	const { businesses } = useBusiness();
	const [search, setSearch] = useState("");
	const limit = useBusinessLimit();
	const canRegister = !isStaffMode && businesses.length < limit;

	return (
		<View style={[styles.container, { backgroundColor: colors.backgroundLight }]}>
			<ScreenHeader title={isStaffMode ? "Donde trabajo" : "Tus negocios"} onBack={() => navigation.goBack()} fontSizeTitle={FontSize.xl} />
			<ScrollView
				keyboardShouldPersistTaps="handled"
				contentContainerStyle={[styles.content, { paddingBottom: canRegister ? clearance : insets.bottom + Spacing.lg }]}
			>
				<SearchInput value={search} onChangeText={setSearch} onClear={() => setSearch("")} colors={colors} placeholder="Buscar negocio" />
				<BusinessSelectorCard all search={search} />
				{!isStaffMode && !canRegister && (
					<Text style={[styles.note, { color: colors.textSecondaryLight }]}>Tu cuenta admite hasta {limit} negocios.</Text>
				)}
			</ScrollView>
			{canRegister && (
				<FloatingSaveButton title="Registrar otro negocio" onPress={() => navigation.navigate("BusinessSetup", { title: "Registrar Negocio" })} />
			)}
		</View>
	);
};

const styles = StyleSheet.create({
	container: { flex: 1 },
	content: { padding: Spacing.md, gap: Spacing.md },
	note: { textAlign: "center", fontSize: FontSize.sm },
});
