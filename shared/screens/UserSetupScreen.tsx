import { ColumnBreak, FormColumns } from "@coco/shared/components/FormColumns";
import React, { useState, useEffect } from "react";
import {
	View,
	StyleSheet,
	TouchableOpacity,
	ActivityIndicator,
	ScrollView,
	Image,
} from "react-native";
import { Text } from "@coco/shared/components/Typography";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useAppStore, useUser, useHasPassword } from "@coco/shared/hooks";
import { useTheme } from "@coco/shared/hooks/useTheme";
import { useRoleColor } from "@coco/shared/hooks/useRoleColor";
import {
	FontSize,
	FontWeight,
	BorderRadius,
	Spacing,
} from "@coco/shared/config/theme";
import { useNavigation } from "@react-navigation/native";
import { Ionicons } from "@expo/vector-icons";
import * as ImagePicker from "expo-image-picker";
import { User } from "@coco/shared/core/entities";
import { useDialog } from "@coco/shared/providers";
import { ScreenHeader, InputField } from "@coco/shared/components";

export const UserSetupScreen = () => {
	const { user } = useAppStore();
	const { colors } = useTheme();
	const accent = useRoleColor();
	const insets = useSafeAreaInsets();
	const navigation = useNavigation();
	const { showDialog } = useDialog();
	const { updateProfile } = useUser();
	// Cuenta solo de Google: sin contraseña de Coco, la pestaña Seguridad (solo «Contraseña») no se muestra.
	const hasPassword = useHasPassword();
	const tabs = TABS.filter((t) => t.id !== "security" || hasPassword);
	const navigation_ = useNavigation<any>();

	const [form, setForm] = useState({
		name: "",
		phone: "",
		avatarUrl: "",
	});

	const [errors, setErrors] = useState<{ name?: string; phone?: string }>({});
	const [tab, setTab] = useState<(typeof TABS)[number]["id"]>("personal");
	const [isSaving, setIsSaving] = useState(false);
	const [isUploadingImage, setIsUploadingImage] = useState(false);
	const [imageToUpload, setImageToUpload] = useState<string | null>(null);

	useEffect(() => {
		setForm({
			name: user?.name || "",
			phone: user?.phone || "",
			avatarUrl: user?.avatarUrl
				? `${user.avatarUrl}?t=${Date.now()}`
				: "",
		});
		setImageToUpload(null);
	}, [user]);

	const handleChange = (field: keyof typeof form, value: string) => {
		setForm((prevForm) => ({ ...prevForm, [field]: value }));
	};

	const textColor = colors.textPrimaryLight;
	const subTextColor = colors.textSecondaryLight;
	const separatorColor = colors.borderLight;

	const handlePickImage = async () => {
		const { status } =
			await ImagePicker.requestMediaLibraryPermissionsAsync();
		if (status !== "granted") {
			showDialog({
				title: "Permiso denegado",
				message: "Necesitamos permiso para acceder a tus fotos.",
				type: "info",
			});
			return;
		}

		const result = await ImagePicker.launchImageLibraryAsync({
			mediaTypes: ["images"],
			allowsEditing: true,
			aspect: [1, 1],
			quality: 0.5,
		});

		if (!result.canceled) {
			const selectedUri = result.assets[0].uri;
			setForm({ ...form, avatarUrl: selectedUri });
			setImageToUpload(selectedUri);
		}
	};

	const handleSave = async () => {
		const phoneDigits = form.phone.replace(/\D/g, "");
		// Colapsa espacios, tabs y saltos de línea (p. ej. pegados) en un solo espacio.
		const name = form.name.replace(/\s+/g, " ").trim();
		const found: typeof errors = {};
		if (!name) found.name = "El nombre no puede estar vacío.";
		if (phoneDigits.length > 0 && phoneDigits.length !== 10) found.phone = "Escribe tu número a 10 dígitos, sin lada del país.";
		setErrors(found);
		if (found.name || found.phone) return;

		setIsSaving(true);
		try {
			const dataToUpdate: Partial<User> = {
				name,
				phone: form.phone.trim(),
				avatarUrl: imageToUpload || user?.avatarUrl || "",
			};

			const response = await updateProfile(dataToUpdate);

			if (response.success) {
				navigation.goBack();
			} else {
				// Si falló la foto se queda en la pantalla con los datos escritos para reintentar.
				showDialog({
					title: response.imageError ? "No se pudo subir la foto" : "Error",
					message: response.imageError ?? "No se pudo actualizar el perfil.",
					type: "info",
				});
			}
		} catch (error) {
			console.log(error);
			showDialog({
				title: "Error inesperado",
				message: "Ocurrió un error al intentar guardar los datos.",
				type: "info",
			});
		} finally {
			setIsSaving(false);
			setIsUploadingImage(false);
		}
	};

	const getInitials = () => {
		const currentName = form.name || user?.name;
		if (!currentName) return "U";
		return currentName
			.split(" ")
			.map((n: string) => n[0])
			.join("")
			.toUpperCase()
			.substring(0, 2);
	};

	const renderPersonal = () => (
		<>
			<Text style={[styles.setupSubtitle, { color: subTextColor }]}>
				{
					"Mantén tu información de contacto actualizada para que tus clientes y repartidores puedan comunicarse contigo."
				}
			</Text>

			{/* AVATAR */}
			<View style={styles.avatarContainer}>
				<TouchableOpacity
					onPress={handlePickImage}
					style={[styles.avatarFrame, { backgroundColor: accent }]}
					activeOpacity={0.8}
				>
					{form.avatarUrl ? (
						<Image
							source={{ uri: form.avatarUrl }}
							style={styles.avatarImage}
						/>
					) : (
						<Text
							style={[styles.avatarText, { color: colors.textOnPrimary }]}
						>
							{getInitials()}
						</Text>
					)}

					<View
						style={[
							styles.cameraIconBadge,
							{
								backgroundColor: colors.floatingBg,
								borderColor: separatorColor,
							},
						]}
					>
						<Ionicons name="camera" size={14} color={textColor} />
					</View>
				</TouchableOpacity>

				<Text style={[styles.avatarLabel, { color: subTextColor }]}>
					{isUploadingImage
						? "Subiendo imagen..."
						: "Toca para cambiar foto"}
				</Text>
			</View>

			<FormColumns>
			<InputField
				label="Nombre completo"
				value={form.name}
				onChangeText={(text) => {
					handleChange("name", text);
					if (errors.name) setErrors((e) => ({ ...e, name: undefined }));
				}}
				maxLength={100}
				error={errors.name}
				placeholder="Tu nombre"
			/>

			<InputField
				label="Teléfono (WhatsApp)"
				value={form.phone}
				onChangeText={(text) => {
					handleChange("phone", text);
					if (errors.phone) setErrors((e) => ({ ...e, phone: undefined }));
				}}
				maxLength={14}
				error={errors.phone}
				placeholder="Ej: 5512345678"
				keyboardType="phone-pad"
			/>

			<ColumnBreak />
			<InputField
				label="Correo electrónico"
				value={user?.email ?? ""}
				editable={false}
			/>
			</FormColumns>

		</>
	);

	const renderSecurity = () => (
		<>
			<Text style={[styles.sectionTitle, { color: textColor }]}>
				Inicio de sesión
			</Text>
			<SettingRow
				title="Contraseña"
				description="Cambia la contraseña con la que inicias sesión."
				onPress={() => navigation_.navigate("ChangePassword")}
				colors={colors}
			/>
		</>
	);

	const renderPrivacy = () => (
		<>
			<Text style={[styles.sectionTitle, { color: textColor }]}>
				Tus datos
			</Text>
			<SettingRow
				title="Eliminar mi cuenta"
				description="Borra tu cuenta y tu información de forma permanente."
				onPress={() => navigation_.navigate("DeleteAccount")}
				colors={colors}
				danger
			/>
		</>
	);

	return (
		<View
			style={[
				styles.screenContainer,
				{ backgroundColor: colors.backgroundLight },
			]}
		>
			<ScreenHeader
				title="Mi Perfil"
				onBack={() => navigation.goBack()}
				fontSizeTitle={FontSize.xl}
			/>

			{/* Pestañas subrayadas */}
			<View
				style={[
					styles.tabs,
					{ borderBottomColor: colors.borderLight },
				]}
			>
				{tabs.map((t) => {
					const active = tab === t.id;
					return (
						<TouchableOpacity
							key={t.id}
							style={[
								styles.tabButton,
								{
									borderBottomColor: active
										? colors.textPrimaryLight
										: colors.backgroundLight,
								},
							]}
							onPress={() => setTab(t.id)}
							activeOpacity={0.7}
							accessibilityRole="tab"
							accessibilityState={{ selected: active }}
						>
							<Text
								style={{
									fontSize: FontSize.md,
									color: active ? textColor : subTextColor,
									fontWeight: active
										? FontWeight.bold
										: FontWeight.medium,
								}}
							>
								{t.label}
							</Text>
						</TouchableOpacity>
					);
				})}
			</View>

			<ScrollView
				contentContainerStyle={[
					styles.scrollContent,
					{ paddingBottom: Spacing.lg },
				]}
				keyboardShouldPersistTaps="handled"
			>
				{tab === "personal" && renderPersonal()}
				{tab === "security" && hasPassword && renderSecurity()}
				{tab === "privacy" && renderPrivacy()}
			</ScrollView>
			{tab === "personal" && (
				<View
					style={[
						styles.footer,
						{
							borderTopColor: colors.borderLight,
							backgroundColor: colors.surfaceLight,
							paddingBottom: Math.max(insets.bottom, Spacing.md),
						},
					]}
				>
			<TouchableOpacity
				style={[
					styles.actionButton,
					{ backgroundColor: accent },
					(isSaving || isUploadingImage) && { opacity: 0.7 },
				]}
				onPress={handleSave}
				disabled={isSaving || isUploadingImage}
				activeOpacity={0.8}
			>
				{isSaving || isUploadingImage ? (
					<ActivityIndicator size="small" color={colors.textOnPrimary} />
				) : (
					<Text
						style={[
							styles.actionButtonText,
							{ color: colors.textOnPrimary },
						]}
					>
						{"Guardar Cambios"}
					</Text>
				)}
			</TouchableOpacity>
				</View>
			)}
		</View>
	);
};

const TABS = [
	{ id: "personal", label: "Personal" },
	{ id: "security", label: "Seguridad" },
	{ id: "privacy", label: "Privacidad" },
] as const;

/** Fila de ajustes: título, descripción y chevron, separadas por línea fina. */
const SettingRow = ({
	title,
	description,
	onPress,
	colors,
	danger,
}: {
	title: string;
	description: string;
	onPress: () => void;
	colors: ReturnType<typeof useTheme>["colors"];
	danger?: boolean;
}) => (
	<TouchableOpacity
		style={[styles.settingRow, { borderBottomColor: colors.borderLight }]}
		onPress={onPress}
		activeOpacity={0.6}
	>
		<View style={styles.settingText}>
			<Text
				style={[
					styles.settingTitle,
					{ color: danger ? colors.error : colors.textPrimaryLight },
				]}
			>
				{title}
			</Text>
			<Text
				style={[
					styles.settingDesc,
					{ color: colors.textSecondaryLight },
				]}
			>
				{description}
			</Text>
		</View>
		<Ionicons
			name="chevron-forward"
			size={20}
			color={colors.textSecondaryLight}
		/>
	</TouchableOpacity>
);

const styles = StyleSheet.create({
	screenContainer: { flex: 1 },
	scrollContent: {
		paddingHorizontal: Spacing.lg,
		paddingTop: Spacing.lg,
	},
	setupSubtitle: {
		textAlign: "justify",
		fontSize: FontSize.md,
		marginBottom: Spacing.xl,
		lineHeight: 22,
	},
	avatarContainer: {
		alignItems: "center",
		marginBottom: Spacing.xl,
	},
	avatarFrame: {
		width: 96,
		height: 96,
		borderRadius: BorderRadius.full,
		justifyContent: "center",
		alignItems: "center",
		position: "relative",
	},
	avatarImage: {
		width: 96,
		height: 96,
		borderRadius: BorderRadius.full,
	},
	avatarText: {
		fontSize: FontSize.title * 1.1,
		fontWeight: FontWeight.black,
	},
	cameraIconBadge: {
		position: "absolute",
		bottom: 0,
		right: 0,
		width: 30,
		height: 30,
		borderRadius: BorderRadius.full,
		justifyContent: "center",
		alignItems: "center",
		borderWidth: 1,
	},
	avatarLabel: {
		fontSize: FontSize.xs,
		marginTop: Spacing.sm,
		fontWeight: FontWeight.medium,
	},
	footer: { paddingHorizontal: Spacing.lg, paddingTop: Spacing.md, borderTopWidth: StyleSheet.hairlineWidth },
	actionButton: {
		borderRadius: BorderRadius.md,
		paddingVertical: Spacing.md,
		justifyContent: "center",
		alignItems: "center",
	},
	tabs: {
		flexDirection: "row",
		borderBottomWidth: StyleSheet.hairlineWidth,
		paddingHorizontal: Spacing.sm,
	},
	tabButton: {
		paddingVertical: Spacing.sm + 2,
		paddingHorizontal: Spacing.md,
		borderBottomWidth: 2,
	},
	sectionTitle: {
		fontSize: FontSize.xl,
		fontWeight: FontWeight.bold,
		marginBottom: Spacing.sm,
	},
	settingRow: {
		flexDirection: "row",
		alignItems: "center",
		paddingVertical: Spacing.md,
		borderBottomWidth: StyleSheet.hairlineWidth,
		gap: Spacing.md,
	},
	settingText: { flex: 1, gap: 2 },
	settingTitle: { fontSize: FontSize.lg, fontWeight: FontWeight.semibold },
	settingDesc: { fontSize: FontSize.md },
	actionButtonText: {
		fontSize: FontSize.lg,
		fontWeight: FontWeight.bold,
	},
});
