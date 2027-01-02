// Ayuda para armar el catálogo: los pasos (también salen solos con el catálogo a medias) y el panel del «?».
import { Linking, ScrollView, StyleSheet, View } from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { AnimatedModal } from "@coco/shared/components/AnimatedModal";
import { PrimaryButton } from "@coco/shared/components/PrimaryButton";
import { SecondaryButton } from "@coco/shared/components/SecondaryButton";
import { Text } from "@coco/shared/components/Typography";
import { BorderRadius, FontSize, FontWeight, Spacing } from "@coco/shared/config/theme";
import { useTheme } from "@coco/shared/hooks/useTheme";
import { useRoleColor } from "@coco/shared/hooks/useRoleColor";
import type { Examples } from "@coco/shared/utils/categoryExamples";

export const GUIDE_URL = "https://coco.mannlex21.dev/guia/negocios";

export const openGuide = () => Linking.openURL(GUIDE_URL);

type Step = [title: string, text: string];

/** `done`: cuántos van hechos; el siguiente se resalta y el resto se atenúa. Sin `done`, todos activos. */
export const CatalogSteps = ({ steps, done }: { steps: Step[]; done?: number }) => {
	const { colors } = useTheme();
	const accent = useRoleColor();
	return (
		<View style={styles.steps}>
			{steps.map(([title, text], i) => {
				const ok = done !== undefined && i < done;
				const later = done !== undefined && i > done;
				return (
					<View key={title} style={[styles.step, { backgroundColor: colors.surfaceLight, borderColor: colors.borderLight }, later && styles.later]}>
						<View style={[styles.number, { backgroundColor: ok ? colors.success : later ? colors.textSecondaryLight : accent }]}>
							{ok ? (
								<Ionicons name="checkmark" size={16} color={colors.textOnPrimary} />
							) : (
								<Text style={[styles.numberText, { color: colors.textOnPrimary }]}>{i + 1}</Text>
							)}
						</View>
						<View style={styles.grow}>
							<Text style={[styles.stepTitle, { color: colors.textPrimaryLight }]}>{title}</Text>
							<Text style={[styles.stepText, { color: colors.textSecondaryLight }]}>{text}</Text>
						</View>
					</View>
				);
			})}
		</View>
	);
};

export type HelpTab = "secciones" | "productos" | "grupoModificadores" | "modificadores" | "ventasCruzadas";

const helpFor = (tab: HelpTab, ex: Examples, service: boolean) => {
	const noun = service ? "servicio" : "producto";
	const Noun = service ? "Servicio" : "Producto";
	const topics: Record<HelpTab, { title: string; steps: Step[]; example: string; action: string }> = {
		secciones: {
			title: "Cómo armar una sección",
			steps: [
				["Ponle nombre", "Agrupa lo parecido, como en un menú."],
				[`Agrega ${noun}s`, "Elige los que ya tienes o crea uno ahí mismo."],
				["Ordénalas", "Arrastra ≡ para poner primero lo más vendido."],
			],
			example: ex.section.split(", ").join(" · "),
			action: "Nueva Sección",
		},
		productos: {
			title: `Cómo crear un ${noun}`,
			steps: [
				["Foto, nombre y precio", "Es lo primero que ve tu cliente."],
				["Agrega lo que aplique", "Toca cada opción de abajo para llenarla. Nada de eso es obligatorio."],
				["Ponlo en una sección", "Fuera de una sección tus clientes no lo ven."],
			],
			example: `${ex.product}: ${ex.description.charAt(0).toLowerCase()}${ex.description.slice(1)}.`,
			action: `Nuevo ${Noun}`,
		},
		grupoModificadores: {
			title: "Cómo poner extras",
			steps: [
				["Crea el grupo", "Es lo que le preguntas al cliente."],
				["Agrega las opciones", "Cada una con su precio extra."],
				[`Ponlo en tus ${noun}s`, `En el ${noun}, «Extras y modificadores».`],
			],
			example: `${ex.group} → ${ex.option}`,
			action: "Nuevo grupo",
		},
		modificadores: {
			title: "Qué es un modificador",
			steps: [
				["Es una sola opción", "Lo que el cliente puede sumar o elegir."],
				["Ponle precio", "Deja cero si no cuesta más."],
				["Súmalo a un grupo", "El cliente lo ve dentro del grupo."],
			],
			example: ex.option,
			action: "Nuevo modificador",
		},
		ventasCruzadas: {
			title: "Cómo sugerir algo más",
			steps: [
				[`Elige un ${noun}`, "El que hará aparecer la sugerencia."],
				["Crea el grupo", "Por ejemplo «¿Algo más?»."],
				["Agrega las sugerencias", "Se ofrecen cuando el cliente pide el primero."],
			],
			example: `Con ${ex.product} ofrece algo que combine.`,
			action: "Nuevo grupo",
		},
	};
	return topics[tab];
};

interface SheetProps {
	visible: boolean;
	onClose: () => void;
	tab: HelpTab;
	examples: Examples;
	service: boolean;
	/** Sin permiso de editar o sin acción posible (sugerencias sin producto) no hay botón de crear. */
	onAction?: () => void;
}

export const CatalogHelpSheet = ({ visible, onClose, tab, examples, service, onAction }: SheetProps) => {
	const { colors } = useTheme();
	const topic = helpFor(tab, examples, service);
	return (
		<AnimatedModal visible={visible} onRequestClose={onClose} variant="sheet">
			<View style={[styles.sheet, { backgroundColor: colors.surfaceLight }]}>
				<ScrollView contentContainerStyle={styles.body}>
					<Text style={[styles.title, { color: colors.textPrimaryLight }]}>{topic.title}</Text>
					<CatalogSteps steps={topic.steps} />
					<View style={[styles.example, { backgroundColor: colors.inputBg }]}>
						<Text style={[styles.stepTitle, { color: colors.textPrimaryLight }]}>Para tu giro</Text>
						<Text style={[styles.stepText, { color: colors.textPrimaryLight }]}>{topic.example}</Text>
					</View>
					{onAction && (
						<PrimaryButton
							title={topic.action}
							onPress={() => {
								onClose();
								onAction();
							}}
						/>
					)}
					<SecondaryButton title="Ver guía completa" onPress={openGuide} />
				</ScrollView>
			</View>
		</AnimatedModal>
	);
};

const styles = StyleSheet.create({
	steps: { gap: Spacing.sm },
	step: { flexDirection: "row", gap: Spacing.sm, padding: Spacing.md, borderWidth: 1, borderRadius: BorderRadius.lg },
	later: { opacity: 0.55 },
	number: { width: 24, height: 24, borderRadius: 12, alignItems: "center", justifyContent: "center" },
	numberText: { fontSize: FontSize.sm, fontWeight: FontWeight.bold },
	grow: { flex: 1 },
	stepTitle: { fontSize: FontSize.md, fontWeight: FontWeight.bold },
	stepText: { fontSize: FontSize.sm },
	sheet: { flexShrink: 1 },
	body: { padding: Spacing.lg, gap: Spacing.sm },
	title: { fontSize: FontSize.xl, fontWeight: FontWeight.bold },
	example: { padding: Spacing.md, borderRadius: BorderRadius.lg },
});
