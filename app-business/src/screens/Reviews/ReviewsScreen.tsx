import React from "react";
import { ScrollView, StyleSheet, View } from "react-native";
import { useNavigation } from "@react-navigation/native";
import { ReviewsSection, ScreenHeader } from "@coco/shared/components";
import { Spacing } from "@coco/shared/config/theme";
import { useAppStore } from "@coco/shared/hooks/useAppStore";
import { useTheme } from "@coco/shared/hooks/useTheme";

/** Calificaciones y comentarios que los clientes le dejaron al negocio activo. */
export const ReviewsScreen = () => {
	const { colors } = useTheme();
	const navigation = useNavigation();
	const business = useAppStore((s) => s.activeBusiness);

	return (
		<View style={[styles.container, { backgroundColor: colors.backgroundLight }]}>
			<ScreenHeader title="Calificaciones" onBack={() => navigation.goBack()} />
			<ScrollView contentContainerStyle={styles.content}>
				{business && <ReviewsSection businessId={business.id} />}
			</ScrollView>
		</View>
	);
};

const styles = StyleSheet.create({
	container: { flex: 1 },
	content: { padding: Spacing.lg, paddingBottom: Spacing.xl },
});
