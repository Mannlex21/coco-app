import React from "react";
import { StyleSheet, View } from "react-native";
import { useNavigation } from "@react-navigation/native";
import { ReviewsScroll, ScreenHeader } from "@coco/shared/components";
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
			<ReviewsScroll key={business?.id} businessId={business?.id} contentContainerStyle={styles.content} />
		</View>
	);
};

const styles = StyleSheet.create({
	container: { flex: 1 },
	content: { padding: Spacing.lg, paddingBottom: Spacing.xl },
});
