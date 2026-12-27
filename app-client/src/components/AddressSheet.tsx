import {
	ScrollView,
	StyleSheet,
	View,
	useWindowDimensions,
} from "react-native";
import { useNavigation } from "@react-navigation/native";
import { Text } from "@coco/shared/components/Typography";
import { BorderRadius, FontSize, FontWeight, Spacing } from "@coco/shared/config/theme";
import { useTheme } from "@coco/shared/hooks/useTheme";
import { AnimatedModal } from "@coco/shared/components/AnimatedModal";
import { SheetActions } from "@coco/shared/components/SheetActions";
import { useAddresses } from "@coco/shared/hooks/useAddresses";
import { AddressRow } from "@coco/shared/components/AddressRow";

interface Props {
	visible: boolean;
	onClose: () => void;
}

/**
 * Elige la dirección de entrega: la elegida pasa a ser la predeterminada y cambia el municipio (y con él los
 * negocios que se ven). Agregar o editar abre la pantalla de formulario (la misma del Perfil).
 */
export const AddressSheet = ({ visible, onClose }: Props) => (
	<AnimatedModal visible={visible} onRequestClose={onClose} variant="sheet">
		<Sheet onClose={onClose} />
	</AnimatedModal>
);

const Sheet = ({ onClose }: { onClose: () => void }) => {
	const { colors } = useTheme();
	const navigation = useNavigation<any>();
	// Crece con su contenido hasta este alto; solo entonces se desplaza por dentro.
	const maxSheetHeight = useWindowDimensions().height * 0.85;
	const { addresses, select, confirmRemove } = useAddresses();

	const openForm = (id?: string) => {
		onClose();
		navigation.navigate("AddressForm", { id });
	};

	return (
		<View style={[styles.sheet, { maxHeight: maxSheetHeight, backgroundColor: colors.surfaceLight }]}>
			<Text style={[styles.title, { color: colors.textPrimaryLight }]}>¿Dónde te entregamos?</Text>
			{addresses.length === 0 ? (
				<Text style={{ color: colors.textSecondaryLight }}>Aún no tienes direcciones guardadas.</Text>
			) : (
				<ScrollView
					style={styles.scroll}
					showsVerticalScrollIndicator={false}
					contentContainerStyle={{ gap: Spacing.sm }}
				>
					{addresses.map((a) => (
						<AddressRow
							key={a.id}
							address={a}
							onPress={() => {
								select(a.id);
								onClose();
							}}
							onEdit={() => openForm(a.id)}
							onRemove={() => confirmRemove(a)}
						/>
					))}
				</ScrollView>
			)}
			<SheetActions cancelTitle="Cerrar" onCancel={onClose} confirmTitle="Agregar" onConfirm={() => openForm()} />
		</View>
	);
};

const styles = StyleSheet.create({
	scroll: { flexShrink: 1 },
	sheet: {
		padding: Spacing.lg,
		gap: Spacing.sm,
		borderTopLeftRadius: BorderRadius.xl,
		borderTopRightRadius: BorderRadius.xl,
	},
	title: { fontSize: FontSize.lg, fontWeight: FontWeight.bold },
});
