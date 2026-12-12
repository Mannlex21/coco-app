import { Platform, View, TouchableOpacity, StyleSheet } from "react-native";
import { AnimatedModal } from "@coco/shared/components/AnimatedModal";
import { SecondaryButton } from "@coco/shared/components/SecondaryButton";
import { Text } from "@coco/shared/components/Typography";
import { useTheme } from "@coco/shared/hooks/useTheme";
import {
	BorderRadius,
	FontSize,
	FontWeight,
	Spacing,
} from "@coco/shared/config/theme";
import {
	appleMapsUrl,
	geoUrl,
	googleMapsUrl,
	wazeUrl,
	type MapTarget,
} from "@coco/shared/utils/maps";

interface Props {
	/** Destino a abrir; `null` mantiene la hoja cerrada. */
	target: MapTarget | null;
	onClose: () => void;
	onOpen: (url: string) => void;
}

/** Hoja para elegir con qué app de mapas llegar a un destino. */
export const MapPickerSheet = ({ target, onClose, onOpen }: Props) => {
	const { colors } = useTheme();

	const apps = target
		? [
				{ id: "google", label: "Google Maps", url: googleMapsUrl(target) },
				...(Platform.OS === "ios"
					? [{ id: "apple", label: "Apple Maps", url: appleMapsUrl(target) }]
					: []),
				{ id: "waze", label: "Waze", url: wazeUrl(target) },
				...(Platform.OS === "android"
					? [{ id: "other", label: "Otras apps de mapas", url: geoUrl(target) }]
					: []),
			]
		: [];

	return (
		<AnimatedModal visible={!!target} onRequestClose={onClose} variant="sheet">
			<View style={[styles.sheet, { backgroundColor: colors.surfaceLight }]}>
				<Text style={[styles.title, { color: colors.textPrimaryLight }]}>
					Cómo llegar con…
				</Text>
				{apps.map((app) => (
					<TouchableOpacity
						key={app.id}
						style={[
							styles.option,
							{
								borderColor: colors.borderLight,
								backgroundColor: colors.backgroundLight,
							},
						]}
						onPress={() => {
							onClose();
							onOpen(app.url);
						}}
					>
						<Text
							style={{ color: colors.textPrimaryLight, fontSize: FontSize.md }}
						>
							{app.label}
						</Text>
					</TouchableOpacity>
				))}
				<SecondaryButton title="Cancelar" onPress={onClose} />
			</View>
		</AnimatedModal>
	);
};

const styles = StyleSheet.create({
	sheet: {
		borderTopLeftRadius: BorderRadius.xl,
		borderTopRightRadius: BorderRadius.xl,
		padding: Spacing.lg,
		gap: Spacing.sm,
	},
	title: {
		fontSize: FontSize.lg,
		fontWeight: FontWeight.bold,
		marginBottom: Spacing.xs,
	},
	option: {
		borderWidth: 1,
		borderRadius: BorderRadius.md,
		padding: Spacing.md,
	},
});
