import { useState } from "react";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useNavigation, useRoute } from "@react-navigation/native";
import {
	ActivityIndicator,
	FlatList,
	StyleSheet,
	TouchableOpacity,
	View,
} from "react-native";
import { Text } from "@coco/shared/components/Typography";
import { FontSize, FontWeight, Spacing } from "@coco/shared/config/theme";
import { useTheme } from "@coco/shared/hooks/useTheme";
import { Ionicons } from "@expo/vector-icons";
import { ScreenHeader, PrimaryButton, saveBarButtonStyle } from "@coco/shared/components";
import { Modifier } from "@coco/shared/core/entities/Modifier";
import { useModifiers } from "@coco/shared/hooks/supabase/useModifiers";

interface RouteParams {
	currentMemoryModifiers?: Modifier[];
	onSelect?: (selected: Modifier[]) => void;
}

// Elegir modificadores que ya existen en el catálogo del negocio.
export const ModifierPicker = () => {
	const navigation = useNavigation<any>();
	const route = useRoute();
	const { colors } = useTheme();
	const insets = useSafeAreaInsets();
	const { currentMemoryModifiers = [], onSelect } =
		(route.params as RouteParams) || {};
	const { modifiers, loading } = useModifiers();
	// Se conserva el orden en que ya estaban y los nuevos van al final.
	const [selectedIds, setSelectedIds] = useState<string[]>(
		currentMemoryModifiers.map((m) => m.id),
	);

	const toggle = (id: string) =>
		setSelectedIds((prev) =>
			prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id],
		);

	const confirm = () => {
		const byId = new Map(modifiers.map((m) => [m.id, m]));
		const selected = selectedIds
			.map((id) => byId.get(id))
			.filter((m): m is NonNullable<typeof m> => !!m)
			.map(({ id, name, extraPrice, isAvailable }) => ({ id, name, extraPrice, isAvailable }));
		onSelect?.(selected);
		navigation.goBack();
	};

	return (
		<View style={{ flex: 1, backgroundColor: colors.backgroundLight }}>
			<ScreenHeader
				title="Agregar existentes"
				onBack={() => navigation.goBack()}
				fontSizeTitle={FontSize.xl}
			/>
			<Text style={[styles.headerSub, { color: colors.textSecondaryLight }]}>
				Selecciona los modificadores que ya creaste para este grupo.
			</Text>
			{loading ? (
				<View style={styles.centered}>
					<ActivityIndicator size="large" color={colors.businessBg} />
				</View>
			) : (
				<FlatList
					data={modifiers}
					keyExtractor={(m) => m.id}
					contentContainerStyle={{ paddingHorizontal: 16, paddingBottom: 20 }}
					ListEmptyComponent={
						<Text style={[styles.empty, { color: colors.textSecondaryLight }]}>
							Todavía no tienes modificadores creados.
						</Text>
					}
					renderItem={({ item }) => {
						const on = selectedIds.includes(item.id);
						return (
							<TouchableOpacity
								style={[styles.card, { borderBottomColor: colors.borderLight }]}
								onPress={() => toggle(item.id)}
								activeOpacity={0.7}
							>
								<View style={{ flex: 1 }}>
									<Text style={[styles.name, { color: colors.textPrimaryLight }]}>
										{item.name}
									</Text>
									<Text style={{ color: colors.textSecondaryLight, fontSize: FontSize.sm }}>
										{item.extraPrice ? `+MXN$${item.extraPrice.toFixed(2)}` : "Sin costo extra"}
										{item.isAvailable ? "" : " · Pausado"}
									</Text>
								</View>
								<Ionicons
									name={on ? "checkbox" : "square-outline"}
									size={26}
									color={on ? colors.businessBg : colors.textSecondaryLight}
								/>
							</TouchableOpacity>
						);
					}}
				/>
			)}
			<View
				style={[
					styles.bottom,
					{ borderTopColor: colors.borderLight, backgroundColor: colors.backgroundLight },
				]}
			>
				<PrimaryButton
					title={`Listo (${selectedIds.length})`}
					style={saveBarButtonStyle}
					onPress={confirm}
					marginBottom={Math.max(insets.bottom, Spacing.md)}
				/>
			</View>
		</View>
	);
};

const styles = StyleSheet.create({
	centered: { flex: 1, justifyContent: "center", alignItems: "center" },
	headerSub: { fontSize: FontSize.md, paddingHorizontal: 16, paddingVertical: Spacing.sm },
	card: {
		flexDirection: "row",
		alignItems: "center",
		paddingVertical: 14,
		borderBottomWidth: StyleSheet.hairlineWidth,
	},
	name: { fontSize: FontSize.md, fontWeight: FontWeight.bold, marginBottom: 2 },
	empty: { textAlign: "center", marginTop: 40, fontSize: FontSize.md },
	bottom: { padding: 16, borderTopWidth: 1 },
});
