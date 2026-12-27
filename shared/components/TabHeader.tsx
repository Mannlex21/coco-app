import { ReactNode } from "react";
import { StyleSheet, TouchableOpacity, View } from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { Text } from "@coco/shared/components/Typography";
import { Skeleton } from "@coco/shared/components/Skeleton";
import { FontSize, FontWeight, Spacing } from "@coco/shared/config/theme";
import { useTheme } from "@coco/shared/hooks/useTheme";

interface Props {
	/** Línea pequeña y delgada de arriba: nombre de la pantalla o saludo. */
	label: string;
	/** Línea grande y en negritas de abajo: normalmente el nombre del negocio o de la app. */
	title: string;
	loadingLabel?: boolean;
	loadingTitle?: boolean;
	/** Si se da, muestra la flecha de regreso a la izquierda de los textos. */
	onBack?: () => void;
	/** Antes de los textos (el logo en tablet). */
	left?: ReactNode;
	/** Acciones a la derecha (campana de notificaciones, etc.). */
	right?: ReactNode;
	/** Si se da, el título es un botón (con flecha), p. ej. para elegir la dirección de entrega. */
	onTitlePress?: () => void;
}

/**
 * Encabezado de las pantallas principales de las 4 apps (referencia: app-business). Siempre el mismo
 * orden y estilo: texto pequeño arriba, texto grande debajo y las acciones a la derecha.
 */
export const TabHeader = ({ label, title, loadingLabel, loadingTitle, right, onTitlePress, onBack, left }: Props) => {
	const { colors } = useTheme();
	return (
		<View style={[styles.header, { backgroundColor: colors.surfaceLight, borderBottomColor: colors.borderLight }]}>
			{onBack && (
				<TouchableOpacity
					style={styles.back}
					onPress={onBack}
					hitSlop={8}
					accessibilityRole="button"
					accessibilityLabel="Regresar"
				>
					<Ionicons name="arrow-back" size={24} color={colors.textPrimaryLight} />
				</TouchableOpacity>
			)}
			{!!left && <View style={styles.back}>{left}</View>}
			<View style={styles.texts}>
				<View style={styles.labelBox}>
					{loadingLabel ? (
						<Skeleton width={110} height={FontSize.md} variant="text" />
					) : (
						<Text style={[styles.label, { color: colors.textSecondaryLight }]} numberOfLines={1}>
							{label}
						</Text>
					)}
				</View>
				<View style={styles.titleBox}>
					{loadingTitle ? (
						<Skeleton width={160} height={FontSize.xl} variant="text" />
					) : onTitlePress ? (
						<TouchableOpacity style={styles.titlePress} onPress={onTitlePress} activeOpacity={0.7}>
							<Text
								style={[styles.title, styles.titleFlex, { color: colors.textPrimaryLight }]}
								numberOfLines={1}
							>
								{title}
							</Text>
							<Ionicons name="chevron-down" size={18} color={colors.textPrimaryLight} />
						</TouchableOpacity>
					) : (
						<Text style={[styles.title, { color: colors.textPrimaryLight }]} numberOfLines={1}>
							{title}
						</Text>
					)}
				</View>
			</View>
			{!!right && <View style={styles.right}>{right}</View>}
		</View>
	);
};

const styles = StyleSheet.create({
	header: {
		flexDirection: "row",
		alignItems: "center",
		paddingHorizontal: Spacing.lg,
		paddingTop: Spacing.sm,
		paddingBottom: Spacing.xs,
		borderBottomWidth: StyleSheet.hairlineWidth,
	},
	texts: { flex: 1 },
	back: { marginRight: Spacing.md },
	labelBox: { minHeight: FontSize.md, justifyContent: "center" },
	label: { fontSize: FontSize.md, fontWeight: FontWeight.medium },
	titleBox: { marginBottom: Spacing.xs, minHeight: FontSize.xl, justifyContent: "center" },
	title: { fontSize: FontSize.xl, fontWeight: FontWeight.bold, letterSpacing: -0.5 },
	titlePress: { flexDirection: "row", alignItems: "center", gap: Spacing.xs },
	titleFlex: { flexShrink: 1 },
	right: { flexDirection: "row", alignItems: "center", gap: Spacing.sm, marginLeft: Spacing.md },
});
