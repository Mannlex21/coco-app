import { useState } from "react";
import {
	StyleSheet,
	TouchableOpacity,
	View,
} from "react-native";
import { Text } from "@coco/shared/components/Typography";
import { Ionicons } from "@expo/vector-icons";
import { BorderRadius, FontSize, FontWeight, Spacing } from "@coco/shared/config/theme";
import { useTheme } from "@coco/shared/hooks/useTheme";
import { AnimatedModal } from "@coco/shared/components/AnimatedModal";
import { InputField } from "@coco/shared/components/InputField";
import { PrimaryButton } from "@coco/shared/components/PrimaryButton";
import { SecondaryButton } from "@coco/shared/components/SecondaryButton";

const Card = ({ title, children }: { title: string; children: React.ReactNode }) => {
	const { colors } = useTheme();
	return (
		<View style={[styles.card, { backgroundColor: colors.surfaceLight }]}>
			<Text style={[styles.title, { color: colors.textPrimaryLight }]}>{title}</Text>
			{children}
		</View>
	);
};

interface ReasonProps {
	visible: boolean;
	title: string;
	label: string;
	confirmLabel: string;
	minLength?: number;
	loading?: boolean;
	onClose: () => void;
	onConfirm: (text: string) => void;
}

/** Pide un texto (motivo de cancelación o de un reporte). */
export const ReasonModal = (props: ReasonProps) => (
	<AnimatedModal visible={props.visible} onRequestClose={props.onClose}>
		<ReasonCard {...props} />
	</AnimatedModal>
);

const ReasonCard = ({ title, label, confirmLabel, minLength = 0, loading, onClose, onConfirm }: ReasonProps) => {
	const { colors } = useTheme();
	const [text, setText] = useState("");
	return (
		<Card title={title}>
			<InputField label={label} value={text} onChangeText={setText} multiline maxLength={200} />
			<View style={styles.buttons}>
				<SecondaryButton title="Cancelar" onPress={onClose} style={styles.flex} />
				<PrimaryButton title={confirmLabel} disabled={text.trim().length < minLength} loading={loading} onPress={() => onConfirm(text.trim())} style={styles.flex} />
			</View>
		</Card>
	);
};

const Stars = ({ value, onChange }: { value: number; onChange: (v: number) => void }) => {
	const { colors } = useTheme();
	return (
		<View style={styles.stars}>
			{[1, 2, 3, 4, 5].map((n) => (
				<TouchableOpacity key={n} onPress={() => onChange(n)} hitSlop={6}>
					<Ionicons name={n <= value ? "star" : "star-outline"} size={32} color={n <= value ? colors.warning : colors.textSecondaryLight} />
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
	<AnimatedModal visible={props.visible} onRequestClose={props.onClose}>
		<RatingCard {...props} />
	</AnimatedModal>
);

const RatingCard = ({ withDriver, withBusiness = true, loading, onClose, onSubmit }: RatingProps) => {
	const { colors } = useTheme();
	const [business, setBusiness] = useState(0);
	const [driver, setDriver] = useState(0);
	const [title, setTitle] = useState("");
	const [comment, setComment] = useState("");
	const ready = (!withBusiness || business > 0) && (!withDriver || driver > 0);
	return (
		<Card title={withBusiness ? "Califica tu pedido" : "Califica a tu repartidor"}>
			{withBusiness && (
				<>
					<Text style={{ color: colors.textSecondaryLight }}>Negocio</Text>
					<Stars value={business} onChange={setBusiness} />
				</>
			)}
			{withDriver && (
				<>
					<Text style={{ color: colors.textSecondaryLight }}>Repartidor</Text>
					<Stars value={driver} onChange={setDriver} />
				</>
			)}
			<InputField label="Título (opcional)" value={title} onChangeText={setTitle} placeholder="Ej. Muy buen servicio" maxLength={80} />
			<InputField label="Comentario (opcional)" value={comment} onChangeText={setComment} multiline maxLength={300} />
			<View style={styles.buttons}>
				<SecondaryButton title="Ahora no" onPress={onClose} style={styles.flex} />
				<PrimaryButton
					title="Enviar"
					disabled={!ready}
					loading={loading}
					onPress={() => onSubmit(business, withDriver ? driver : null, title, comment)}
					style={styles.flex}
				/>
			</View>
		</Card>
	);
};

const styles = StyleSheet.create({
	card: { margin: Spacing.lg, padding: Spacing.lg, gap: Spacing.sm, borderRadius: BorderRadius.lg },
	title: { fontSize: FontSize.lg, fontWeight: FontWeight.bold },
	stars: { flexDirection: "row", gap: Spacing.sm },
	buttons: { flexDirection: "row", gap: Spacing.sm },
	flex: { flex: 1 },
});
