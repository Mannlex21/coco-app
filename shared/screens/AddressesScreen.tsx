import { ScrollView, StyleSheet, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { Text } from "@coco/shared/components/Typography";
import { ScreenHeader, PrimaryButton } from "@coco/shared/components";
import { FontSize, Spacing } from "@coco/shared/config/theme";
import { useTheme } from "@coco/shared/hooks/useTheme";
import { useAddresses } from "@/hooks/useAddresses";
import { AddressRow } from "@/components/AddressRow";

/** Perfil → Direcciones: administra las direcciones guardadas. La elegida es la que se usa para entregar. */
export const AddressesScreen = ({ navigation }: any) => {
	const { colors } = useTheme();
	const insets = useSafeAreaInsets();
	const { addresses, current, select, confirmRemove } = useAddresses();

	return (
		<View style={{ flex: 1, backgroundColor: colors.backgroundLight }}>
			<ScreenHeader title="Direcciones" onBack={() => navigation.goBack()} fontSizeTitle={FontSize.xl} />
			<ScrollView contentContainerStyle={styles.content} showsVerticalScrollIndicator={false}>
				{addresses.length === 0 ? (
					<Text style={{ color: colors.textSecondaryLight }}>
						Aún no tienes direcciones. Agrega una para que te lleguen tus pedidos.
					</Text>
				) : (
					<Text style={{ color: colors.textSecondaryLight }}>
						Toca una para usarla en tus entregas.
					</Text>
				)}
				{addresses.map((a) => (
					<AddressRow
						key={a.id}
						address={a}
						active={a.id === current?.id}
						onPress={() => select(a.id)}
						onEdit={() => navigation.navigate("AddressForm", { id: a.id })}
						onRemove={() => confirmRemove(a)}
					/>
				))}
			</ScrollView>
			<View style={[styles.footer, { paddingBottom: Math.max(insets.bottom, Spacing.md) }]}>
				<PrimaryButton title="Agregar dirección" onPress={() => navigation.navigate("AddressForm", {})} />
			</View>
		</View>
	);
};

const styles = StyleSheet.create({
	content: { padding: Spacing.md, gap: Spacing.sm },
	footer: { paddingHorizontal: Spacing.md, paddingTop: Spacing.sm },
});
