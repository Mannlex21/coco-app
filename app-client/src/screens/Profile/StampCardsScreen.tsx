import { useCallback } from "react";
import { ActivityIndicator, RefreshControl, ScrollView, StyleSheet, TouchableOpacity, View } from "react-native";
import { useFocusEffect, useNavigation } from "@react-navigation/native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { EmptyState } from "@coco/shared/components/EmptyState";
import { ScreenHeader } from "@coco/shared/components/ScreenHeader";
import { StampCard } from "@coco/shared/components/StampCard";
import { PageColumn } from "@coco/shared/components/WideLayout";
import { BorderRadius, FontSize, Spacing } from "@coco/shared/config/theme";
import { useStampCards } from "@coco/shared/hooks/supabase/useStampCards";
import { useTheme } from "@coco/shared/hooks/useTheme";

/** Todas las tarjetas de sellos del cliente; al tocar una se abre el negocio. */
export const StampCardsScreen = () => {
	const navigation = useNavigation<any>();
	const insets = useSafeAreaInsets();
	const { colors } = useTheme();
	const { cards, error, reload } = useStampCards();

	useFocusEffect(
		useCallback(() => {
			reload();
		}, [reload]),
	);

	return (
		<View style={{ flex: 1, backgroundColor: colors.backgroundLight }}>
			<PageColumn>
				<ScreenHeader title="Mis sellos" onBack={() => navigation.goBack()} fontSizeTitle={FontSize.xl} />
				<ScrollView
					contentContainerStyle={[styles.content, { paddingBottom: insets.bottom + Spacing.lg }]}
					refreshControl={<RefreshControl refreshing={false} onRefresh={reload} colors={[colors.clientBg]} />}
				>
					{!cards ? (
						error ? (
							<EmptyState isFiltering={false} colors={colors} title="Algo salió mal" description="No se pudieron cargar tus sellos." onRetry={reload} />
						) : (
							<ActivityIndicator color={colors.clientBg} />
						)
					) : cards.length === 0 ? (
						<EmptyState isFiltering={false} colors={colors} title="Aún no tienes sellos" description="Cuando pidas en un negocio con tarjeta de sellos, aquí verás cuántos llevas." />
					) : (
						cards.map((card) => (
							<TouchableOpacity
								key={card.businessId}
								activeOpacity={0.8}
								onPress={() => navigation.navigate("BusinessDetail", { businessId: card.businessId })}
								style={[styles.card, { backgroundColor: colors.surfaceLight, borderColor: colors.borderLight }]}
							>
								<StampCard card={card} title={card.businessName} />
							</TouchableOpacity>
						))
					)}
				</ScrollView>
			</PageColumn>
		</View>
	);
};

const styles = StyleSheet.create({
	content: { padding: Spacing.md, gap: Spacing.sm },
	card: { borderWidth: 1, borderRadius: BorderRadius.lg, padding: Spacing.md },
});
