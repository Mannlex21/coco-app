import { useMemo, type ComponentProps } from "react";
import {
	View,
	StyleSheet,
	TouchableOpacity,
	Image,
} from "react-native";
import { Text } from "@coco/shared/components/Typography";
import { Ionicons } from "@expo/vector-icons";
import { useAppStore, useUser } from "@coco/shared/hooks";
import { useTheme } from "@coco/shared/hooks/useTheme";
import { useRoleColor } from "@coco/shared/hooks/useRoleColor";
import {
	FontSize,
	FontWeight,
	BorderRadius,
	Spacing,
} from "@coco/shared/config/theme";
import { useNavigation } from "@react-navigation/native";

export interface ProfileBadge {
	label: string;
	icon: ComponentProps<typeof Ionicons>["name"];
	/** Clave de la paleta (p. ej. "success"), no un color suelto. */
	color: "success" | "warning" | "error" | "textSecondaryLight";
}

export const ProfileHeader = ({ badge }: { badge?: ProfileBadge | null }) => {
	const { user } = useAppStore();
	const appRole = useAppStore((s) => s.appRole);
	const statusBadge = badge ?? null;
	const { colors } = useTheme();
	const accent = useRoleColor();
	const navigation = useNavigation<any>();

	const { userData } = useUser();
	const rawAvatarUrl = userData?.avatarUrl || user?.avatarUrl;
	const lastUpdate = userData?.updatedAt
		? new Date(userData.updatedAt).getTime()
		: 0;

	const avatarUrl = useMemo(() => {
		if (!rawAvatarUrl) return null;
		const timestamp = lastUpdate || Date.now();

		return rawAvatarUrl.startsWith("http")
			? `${rawAvatarUrl}?t=${timestamp}`
			: rawAvatarUrl;
	}, [rawAvatarUrl, lastUpdate]);

	// Mapeo utilizando las propiedades exactas de tu interface ColorPalette
	const textColor = colors.textPrimaryLight;
	const subTextColor = colors.textSecondaryLight;
	const separatorColor = colors.borderLight;

	const getInitials = () => {
		const currentName = userData?.name || user?.name;
		if (!currentName) return "U";
		const words = currentName.trim().split(/\s+/).filter(Boolean);
		// Máximo 2 letras: la del primer nombre y la del último apellido.
		const letters = words.length > 1 ? words[0][0] + words[words.length - 1][0] : words[0]?.[0] ?? "";
		return letters.toUpperCase() || "U";
	};
	const isBusiness = (appRole ?? user?.role) === "business";
	// Tono suave del estado (fondo de la etiqueta); sin variante clara en la paleta, el gris de los campos.
	const badgeTint = statusBadge
		? { success: colors.successLight, warning: colors.warningLight, error: colors.errorLight, textSecondaryLight: colors.inputBg }[statusBadge.color]
		: undefined;

	return (
		<View
			style={[
				styles.header,
				{
					backgroundColor: colors.backgroundLight,
					// El margen superior del sistema ya lo pone la raíz de la app (SafeAreaView): no se suma aquí.
					borderBottomColor: separatorColor,
				},
			]}
		>
			<View style={styles.profileHeaderContent}>
				{/* Avatar con aro del color de la app y punto del estado */}
				<View style={[styles.avatarRing, { borderColor: accent }]}>
				<View
					style={[
						styles.avatarPlaceholder,
						{ backgroundColor: accent },
					]}
				>
					{avatarUrl ? (
						<Image
							source={{ uri: avatarUrl }}
							style={styles.avatarImage}
						/>
					) : isBusiness ? (
						// Sin foto, el negocio se identifica con una tienda y no con las iniciales de su dueño.
						<Ionicons name="storefront" size={30} color={colors.textOnPrimary} />
					) : (
						<Text style={[styles.avatarText, { color: colors.textOnPrimary }]}>
							{getInitials()}
						</Text>
					)}
				</View>
				{statusBadge && (
					<View style={[styles.statusDot, { backgroundColor: colors[statusBadge.color], borderColor: colors.backgroundLight }]} />
				)}
				</View>

				{/* Información del Usuario: tocarla abre su página de información. */}
				<TouchableOpacity
					style={styles.headerInfo}
					onPress={() => navigation.navigate("UserSetup")}
					activeOpacity={0.6}
					accessibilityRole="button"
					accessibilityLabel="Ver y editar mi información"
				>
					<Text style={[styles.userName, { color: textColor }]}>
						{userData?.name || user?.name || "Usuario"}
					</Text>
					<View style={styles.phoneRow}>
						<Ionicons name="call-outline" size={14} color={subTextColor} />
						<Text style={[styles.userPhone, { color: subTextColor }]}>
							{userData?.phone || user?.phone || "Sin teléfono"}
						</Text>
					</View>

					{/* Badge Verificado */}
					{statusBadge && (
						<View
							style={[
								styles.badge,
								{ backgroundColor: badgeTint },
							]}
						>
							<Ionicons
								name={statusBadge.icon}
								size={14}
								color={colors[statusBadge.color]}
							/>
							<Text
								style={[styles.badgeText, { color: colors.textPrimaryLight }]}
							>
								{statusBadge.label}
							</Text>
						</View>
					)}
				</TouchableOpacity>
			</View>
		</View>
	);
};

const styles = StyleSheet.create({
	header: {
		paddingHorizontal: Spacing.md,
		paddingTop: Spacing.sm,
		paddingBottom: Spacing.md,
		borderBottomWidth: StyleSheet.hairlineWidth,
	},
	profileHeaderContent: {
		flexDirection: "row",
		alignItems: "center",
		marginTop: Spacing.xs,
	},
	avatarRing: {
		width: 74,
		height: 74,
		borderRadius: BorderRadius.full,
		borderWidth: 2,
		alignItems: "center",
		justifyContent: "center",
	},
	statusDot: {
		position: "absolute",
		right: -2,
		bottom: -2,
		width: 20,
		height: 20,
		borderRadius: 10,
		borderWidth: 3,
	},
	phoneRow: { flexDirection: "row", alignItems: "center", gap: 4, marginTop: 1 },
	avatarPlaceholder: {
		width: 64,
		height: 64,
		borderRadius: BorderRadius.full,
		justifyContent: "center",
		alignItems: "center",
		overflow: "hidden",
	},
	avatarText: {
		textAlign: "center",
		fontSize: FontSize.lg,
		fontWeight: FontWeight.black,
	},
	headerInfo: {
		flex: 1,
		marginLeft: Spacing.md,
	},
	userName: {
		fontSize: FontSize.lg,
		fontWeight: FontWeight.bold,
	},
	userPhone: {
		fontSize: FontSize.sm,
	},
	badge: {
		flexDirection: "row",
		alignItems: "center",
		paddingVertical: 4,
		paddingHorizontal: Spacing.sm,
		borderRadius: BorderRadius.md,
		marginTop: Spacing.xs,
		alignSelf: "flex-start",
	},
	badgeText: {
		fontSize: 12,
		fontWeight: FontWeight.bold,
		marginLeft: 4,
		textTransform: "uppercase",
	},
	avatarImage: {
		width: "100%",
		height: "100%",
		resizeMode: "cover",
	},
});
