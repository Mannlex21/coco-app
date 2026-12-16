import { StyleSheet, TouchableOpacity, View } from "react-native";
import { Text } from "@coco/shared/components/Typography";
import { AnimatedModal } from "@coco/shared/components/AnimatedModal";
import { SheetActions } from "@coco/shared/components/SheetActions";
import { SegmentedChoice } from "@coco/shared/components/SegmentedChoice";
import { BUSINESS_CARD_VIEWS, type BusinessCardView } from "@coco/shared/storefront/BusinessCard";
import { BorderRadius, FontSize, FontWeight, Spacing } from "@coco/shared/config/theme";
import { useTheme } from "@coco/shared/hooks/useTheme";

interface Props {
	visible: boolean;
	onClose: () => void;
	options: { id: string; label: string }[];
	selected: string[];
	onToggle: (id: string) => void;
	onClear: () => void;
	view: BusinessCardView;
	onViewChange: (view: BusinessCardView) => void;
}

/** Filtros de la lista de negocios (Abierto ahora, Envío gratis…): se aplican al tocarlos. */
export const FilterSheet = ({ visible, onClose, options, selected, onToggle, onClear, view, onViewChange }: Props) => {
	const { colors } = useTheme();
	return (
		<AnimatedModal visible={visible} onRequestClose={onClose} variant="sheet">
			<View style={[styles.sheet, { backgroundColor: colors.surfaceLight }]}>
				<Text style={[styles.title, { color: colors.textPrimaryLight }]}>Filtros</Text>
				<View style={styles.chips}>
					{options.map((o) => {
						const active = selected.includes(o.id);
						return (
							<TouchableOpacity
								key={o.id}
								onPress={() => onToggle(o.id)}
								style={[styles.chip, { backgroundColor: active ? colors.textPrimaryLight : colors.inputBg }]}
							>
								<Text
									style={{
										color: active ? colors.backgroundLight : colors.textPrimaryLight,
										fontSize: FontSize.sm,
										fontWeight: FontWeight.semibold,
									}}
								>
									{o.label}
								</Text>
							</TouchableOpacity>
						);
					})}
				</View>
				<SegmentedChoice label="Cómo ver los negocios" value={view} options={BUSINESS_CARD_VIEWS} onChange={onViewChange} />
				<SheetActions
					cancelTitle="Limpiar"
					onCancel={onClear}
					confirmTitle="Listo"
					onConfirm={onClose}
				/>
			</View>
		</AnimatedModal>
	);
};

const styles = StyleSheet.create({
	sheet: {
		padding: Spacing.lg,
		gap: Spacing.md,
		borderTopLeftRadius: 20,
		borderTopRightRadius: 20,
	},
	title: { fontSize: FontSize.lg, fontWeight: FontWeight.bold },
	chips: { flexDirection: "row", flexWrap: "wrap", gap: Spacing.sm },
	chip: { paddingHorizontal: Spacing.md, paddingVertical: Spacing.sm, borderRadius: BorderRadius.md },
});
