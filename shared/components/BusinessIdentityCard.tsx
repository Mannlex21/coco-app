import { StyleSheet, TouchableOpacity, View } from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { BusinessImage } from "./BusinessImage";
import { ContactButtons, type ContactButtonsProps } from "./ContactButtons";
import { Text } from "./Typography";
import { BorderRadius, FontSize, FontWeight, Spacing } from "../config/theme";
import { useTheme } from "../hooks/useTheme";

interface Props {
	logoUrl?: string | null;
	/** Para personas (cliente, repartidor): ícono en lugar del logo. */
	icon?: React.ComponentProps<typeof Ionicons>["name"];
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
	/** Botones de cómo llegar, llamar y WhatsApp bajo la fila de identidad (solo los que traigan acción). */
	contact?: ContactButtonsProps;
	/** Acción a la derecha de la fila (p. ej. vaciar el carrito). */
	right?: React.ReactNode;
	/** Contenido bajo la fila de identidad, dentro de la misma tarjeta. */
	children?: React.ReactNode;
	/** Cuando el nombre aún carga. */
	nameSlot?: React.ReactNode;
}

/**
 * Tarjeta de identidad: logo (negocio) o ícono (persona), nombre y una línea corta, con los botones de contacto debajo si se piden.
 * La misma en el carrito, la confirmación y el detalle del pedido de todas las apps.
 */
export const BusinessIdentityCard = ({ logoUrl, icon, name, subtitle, logoSize = 48, onPress, accessibilityLabel, onLogoPress, onLogoFail, contact, right, children, nameSlot }: Props) => {
	const { colors } = useTheme();
	const logo = icon ? (
		<View style={[styles.logo, styles.iconBox, { width: logoSize, height: logoSize, backgroundColor: colors.inputBg }]}>
			<Ionicons name={icon} size={logoSize * 0.5} color={colors.textSecondaryLight} />
		</View>
	) : (
		<BusinessImage kind="logo" uri={logoUrl} style={[styles.logo, { width: logoSize, height: logoSize }]} onFail={onLogoFail} />
	);
	const hasContact = !!contact && !!(contact.onRoute || contact.onCall || contact.onWhatsapp);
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
			{hasContact && <ContactButtons {...contact} />}
			{children}
		</View>
	);
};

const styles = StyleSheet.create({
	card: { padding: Spacing.md, gap: Spacing.sm, borderWidth: StyleSheet.hairlineWidth, borderRadius: BorderRadius.lg },
	row: { flexDirection: "row", alignItems: "center", gap: Spacing.md },
	link: { flex: 1, flexDirection: "row", alignItems: "center", gap: Spacing.md },
	logo: { borderRadius: BorderRadius.md, overflow: "hidden" },
	iconBox: { alignItems: "center", justifyContent: "center" },
	info: { flex: 1 },
	name: { fontSize: FontSize.lg, fontWeight: FontWeight.bold },
});
