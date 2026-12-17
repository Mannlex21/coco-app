import { useState } from "react";
import { ScrollView, StyleSheet, TouchableOpacity, View } from "react-native";
import { Text } from "@coco/shared/components/Typography";
import { Ionicons } from "@expo/vector-icons";
import { BorderRadius, FontSize, FontWeight, Spacing } from "@coco/shared/config/theme";
import { useTheme } from "@coco/shared/hooks/useTheme";
import { useFormKeys } from "@coco/shared/hooks/useFormKeys";
import { AnimatedModal } from "@coco/shared/components/AnimatedModal";
import { InputField } from "@coco/shared/components/InputField";
import { SheetActions } from "@coco/shared/components/SheetActions";

/**
 * Hoja inferior con título, campos desplazables y botones siempre visibles al pie
 * (mismo patrón que FilterSheet/CounterOfferSheet). Con el teclado abierto, la hoja se
 * encoge al espacio libre (AnimatedModal) y los campos se desplazan por dentro.
 */
const Sheet = ({ title, children, actions }: { title: string; children: React.ReactNode; actions: React.ReactNode }) => {
	const { colors } = useTheme();
	return (
		<View style={[styles.sheet, { backgroundColor: colors.surfaceLight }]}>
			<Text style={[styles.title, { color: colors.textPrimaryLight }]}>{title}</Text>
			<ScrollView style={styles.body} contentContainerStyle={styles.bodyContent} keyboardShouldPersistTaps="handled">
				{children}
			</ScrollView>
			{actions}
		</View>
	);
};

interface ReasonProps {
	visible: boolean;
	title: string;
	label: string;
	// Aviso opcional sobre el campo (p. ej. qué pasa con el apartado al cancelar).
	message?: string;
	confirmLabel: string;
	minLength?: number;
	loading?: boolean;
	onClose: () => void;
	onConfirm: (text: string) => void;
}

/** Pide un texto (motivo de cancelación o de un reporte). */
export const ReasonModal = (props: ReasonProps) => (
	<AnimatedModal visible={props.visible} onRequestClose={props.onClose} variant="sheet">
		<ReasonSheet {...props} />
	</AnimatedModal>
);

const ReasonSheet = ({ title, label, message, confirmLabel, minLength = 0, loading, onClose, onConfirm }: ReasonProps) => {
	const { colors } = useTheme();
	const [text, setText] = useState("");
	return (
		<Sheet
			title={title}
			actions={
				<SheetActions
					onCancel={onClose}
					confirmTitle={confirmLabel}
					disabled={text.trim().length < minLength}
					loading={loading}
					onConfirm={() => onConfirm(text.trim())}
				/>
			}
		>
			{!!message && <Text style={[styles.message, { color: colors.textSecondaryLight }]}>{message}</Text>}
			<InputField label={label} value={text} onChangeText={setText} multiline lines={4} maxLength={200} />
		</Sheet>
	);
};

const Stars = ({ value, onChange, testID }: { value: number; onChange: (v: number) => void; testID: string }) => {
	const { colors } = useTheme();
	return (
		<View style={styles.stars}>
			{[1, 2, 3, 4, 5].map((n) => (
				<TouchableOpacity
					key={n}
					onPress={() => onChange(n)}
					style={styles.star}
					accessibilityRole="button"
					accessibilityLabel={`${n} de 5 estrellas`}
					accessibilityState={{ selected: n === value }}
					testID={`${testID}-${n}`}
				>
					<Ionicons name={n <= value ? "star" : "star-outline"} size={36} color={n <= value ? colors.warning : colors.textSecondaryLight} />
				</TouchableOpacity>
			))}
		</View>
	);
};

interface RatingProps {
	visible: boolean;
	/** Solo los pedidos con repartidor califican también al repartidor. */
	withDriver: boolean;
	/** Un mandado no tiene negocio: solo se califica al repartidor. */
	withBusiness?: boolean;
	loading?: boolean;
	onClose: () => void;
	onSubmit: (businessRating: number, driverRating: number | null, title: string, comment: string) => void;
}

export const RatingModal = (props: RatingProps) => (
	<AnimatedModal visible={props.visible} onRequestClose={props.onClose} variant="sheet">
		<RatingSheet {...props} />
	</AnimatedModal>
);

const RatingSheet = ({ withDriver, withBusiness = true, loading, onClose, onSubmit }: RatingProps) => {
	const { colors } = useTheme();
	const [business, setBusiness] = useState(0);
	const [driver, setDriver] = useState(0);
	const [title, setTitle] = useState("");
	const [comment, setComment] = useState("");
	const keys = useFormKeys();
	const ready = (!withBusiness || business > 0) && (!withDriver || driver > 0);
	return (
		<Sheet
			title={withBusiness ? "Califica tu pedido" : "Califica a tu repartidor"}
			actions={
				<SheetActions
					cancelTitle="Ahora no"
					onCancel={onClose}
					confirmTitle="Enviar"
					disabled={!ready}
					loading={loading}
					onConfirm={() => onSubmit(business, withDriver ? driver : null, title, comment)}
				/>
			}
		>
			{withBusiness && (
				<>
					<Text style={[styles.label, { color: colors.textSecondaryLight }]}>Negocio</Text>
					<Stars value={business} onChange={setBusiness} testID="stars-negocio" />
				</>
			)}
			{withDriver && (
				<>
					<Text style={[styles.label, { color: colors.textSecondaryLight }]}>Repartidor</Text>
					<Stars value={driver} onChange={setDriver} testID="stars-repartidor" />
				</>
			)}
			<InputField label="Título (opcional)" value={title} onChangeText={setTitle} placeholder="Ej. Muy buen servicio" maxLength={80} {...keys.next(0)} />
			<InputField label="Comentario (opcional)" value={comment} onChangeText={setComment} {...keys.field(1)} multiline lines={4} maxLength={300} />
		</Sheet>
	);
};

const styles = StyleSheet.create({
	message: { fontSize: FontSize.sm, marginBottom: Spacing.sm },
	sheet: {
		flexShrink: 1,
		padding: Spacing.lg,
		gap: Spacing.sm,
		borderTopLeftRadius: BorderRadius.xl,
		borderTopRightRadius: BorderRadius.xl,
	},
	title: { fontSize: FontSize.lg, fontWeight: FontWeight.bold },
	body: { flexGrow: 0, flexShrink: 1 },
	bodyContent: { paddingBottom: Spacing.xs },
	label: { fontSize: FontSize.sm, fontWeight: FontWeight.semibold, marginTop: Spacing.xs },
	stars: { flexDirection: "row", gap: Spacing.xs },
	star: { minWidth: 44, minHeight: 44, alignItems: "center", justifyContent: "center" },
});
