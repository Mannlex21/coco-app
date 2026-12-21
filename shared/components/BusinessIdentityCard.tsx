import { StyleSheet, TouchableOpacity, View } from "react-native";
import { BusinessImage } from "./BusinessImage";
import { Text } from "./Typography";
import { BorderRadius, FontSize, FontWeight, Spacing } from "../config/theme";
import { useTheme } from "../hooks/useTheme";

interface Props {
	logoUrl?: string | null;
	name: string;
	/** Giro u otra línea corta bajo el nombre. */
	subtitle?: string;
	/** Lado del logo (48 en listas y carrito, más grande en la tienda). */
	logoSize?: number;
	/** Al tocar la fila se abre algo (p. ej. la tienda). */
	onPress?: () => void;
	accessibilityLabel?: string;
	/** Al tocar solo el logo (p. ej. verlo a pantalla completa); gana sobre `onPress`. */
	onLogoPress?: () => void;
	onLogoFail?: () => void;
	/** Acción a la derecha de la fila (p. ej. vaciar el carrito). */
	right?: React.ReactNode;
	/** Contenido bajo la fila de identidad, dentro de la misma tarjeta. */
	children?: React.ReactNode;
	/** Cuando el nombre aún carga. */
	nameSlot?: React.ReactNode;
}

/** Tarjeta del negocio: logo, nombre y giro. La misma en el carrito, la confirmación del pedido y el encabezado de la tienda. */
export const BusinessIdentityCard = ({ logoUrl, name, subtitle, logoSize = 48, onPress, accessibilityLabel, onLogoPress, onLogoFail, right, children, nameSlot }: Props) => {
	const { colors } = useTheme();
	const logo = <BusinessImage kind="logo" uri={logoUrl} style={[styles.logo, { width: logoSize, height: logoSize }]} onFail={onLogoFail} />;
	const text = (
		<View style={styles.info}>
			{nameSlot ?? (
				<Text style={[styles.name, { color: colors.textPrimaryLight }]} numberOfLines={1}>
					{name}
				</Text>
			)}
			{!!subtitle && (
				<Text style={{ color: colors.textSecondaryLight, fontSize: FontSize.sm }} numberOfLines={1}>
					{subtitle}
				</Text>
			)}
		</View>
	);
	return (
		<View style={[styles.card, { backgroundColor: colors.surfaceLight, borderColor: colors.borderLight }]}>
			<View style={styles.row}>
				{onLogoPress ? (
					<>
						<TouchableOpacity onPress={onLogoPress} activeOpacity={0.9} accessibilityRole="imagebutton" accessibilityLabel="Ver la foto del negocio en pantalla completa">
							{logo}
						</TouchableOpacity>
						{text}
					</>
				) : (
					<TouchableOpacity
						style={styles.link}
						disabled={!onPress}
						onPress={onPress}
						activeOpacity={0.7}
						accessibilityRole={onPress ? "button" : undefined}
						accessibilityLabel={accessibilityLabel}
					>
						{logo}
						{text}
					</TouchableOpacity>
				)}
				{right}
			</View>
			{children}
		</View>
	);
};

const styles = StyleSheet.create({
	card: { padding: Spacing.md, gap: Spacing.sm, borderWidth: StyleSheet.hairlineWidth, borderRadius: BorderRadius.lg },
	row: { flexDirection: "row", alignItems: "center", gap: Spacing.md },
	link: { flex: 1, flexDirection: "row", alignItems: "center", gap: Spacing.md },
	logo: { borderRadius: BorderRadius.md, overflow: "hidden" },
	info: { flex: 1 },
	name: { fontSize: FontSize.lg, fontWeight: FontWeight.bold },
});
