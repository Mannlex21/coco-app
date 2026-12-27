import { ScrollView, StyleSheet, View } from "react-native";
import { useTabBarBottom } from "@coco/shared/components/FloatingTabBar";
import { Text } from "@coco/shared/components/Typography";
import { ScreenHeader, PrimaryButton } from "@coco/shared/components";
import { AddressRow } from "@coco/shared/components/AddressRow";
import { FontSize, Spacing } from "@coco/shared/config/theme";
import { useTheme } from "@coco/shared/hooks/useTheme";
import { useAddresses } from "@coco/shared/hooks/useAddresses";
import { useIsTablet } from "@coco/shared/hooks/useIsTablet";
import { FloatingSaveButton, useSaveButtonClearance } from "@coco/shared/components/FloatingSaveButton";

/**
 * Perfil → Direcciones (cliente, repartidor y negocio). La predeterminada es la de las entregas y define el
 * municipio de la cuenta. Las apps registran esta pantalla como "Addresses" y el formulario como "AddressForm".
 */
export const AddressesScreen = ({ navigation }: any) => {
	const { colors } = useTheme();
	const bottomInset = useTabBarBottom();
	const { addresses, select, confirmRemove } = useAddresses();
	const tablet = useIsTablet();
	const clearance = useSaveButtonClearance();
	const add = () => navigation.navigate("AddressForm", {});

	return (
		<View style={{ flex: 1, backgroundColor: colors.backgroundLight }}>
			<ScreenHeader title="Direcciones" onBack={() => navigation.goBack()} fontSizeTitle={FontSize.xl} />
			<ScrollView contentContainerStyle={[styles.content, tablet && { paddingBottom: clearance }]} showsVerticalScrollIndicator={false}>
				<Text style={{ color: colors.textSecondaryLight }}>
					{addresses.length === 0
						? "Aún no tienes direcciones. Agrega una con tu estado y municipio."
						: "Toca una para hacerla tu predeterminada: es la de tus entregas y define tu municipio. Para borrar la predeterminada, primero elige otra."}
				</Text>
				{addresses.map((a) => (
					<AddressRow
						key={a.id}
						address={a}
						onPress={() => select(a.id)}
						onEdit={() => navigation.navigate("AddressForm", { id: a.id })}
						onRemove={() => confirmRemove(a)}
					/>
				))}
			</ScrollView>
			{tablet ? (
				<FloatingSaveButton title="Agregar dirección" onPress={add} />
			) : (
				<View style={[styles.footer, { paddingBottom: Math.max(bottomInset, Spacing.md) }]}>
					<PrimaryButton title="Agregar dirección" onPress={add} />
				</View>
			)}
		</View>
	);
};

const styles = StyleSheet.create({
	content: { padding: Spacing.md, gap: Spacing.sm },
	footer: { paddingHorizontal: Spacing.md, paddingTop: Spacing.sm },
});
