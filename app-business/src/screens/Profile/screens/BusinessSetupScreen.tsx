import { useMemo, useState } from "react";
import { KeyboardAwareScrollView } from "react-native-keyboard-aware-scroll-view";
import {
	View,
	Text,
	StyleSheet,
	Platform,
	TouchableOpacity,
	Image,
} from "react-native";
import { Ionicons } from "@expo/vector-icons";
import * as ImagePicker from "expo-image-picker";
import { StorageRepository } from "@coco/shared/infrastructure/supabase/StorageRepository";
import { useSupabaseContext } from "@coco/shared/providers/SupabaseContext";
import { BUSINESS_CATEGORY_LABELS } from "@coco/shared/constants";
import { useTheme } from "@coco/shared/hooks/useTheme";
import { FontSize, FontWeight } from "@coco/shared/config/theme";
import { useDialog } from "@coco/shared/providers/DialogContext";
import { useBusiness } from "@coco/shared/hooks/supabase";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import {
	PrimaryButton,
	ScreenHeader,
	InputField,
} from "@coco/shared/components";

export const BusinessSetupScreen = ({ route, navigation }: any) => {
	const { business } = route.params || {};
	const isEditing = !!business?.id;

	const supabase = useSupabaseContext();
	const storage = useMemo(() => new StorageRepository(supabase), [supabase]);
	const { registerBusiness, updateBusiness, setBusinessActive } =
		useBusiness();

	const [loading, setLoading] = useState(false);
	const { showDialog } = useDialog();
	const { colors } = useTheme();
	const insets = useSafeAreaInsets();

	const textColor = colors.textPrimaryLight;
	const subTextColor = colors.textSecondaryLight;
	const borderColor = colors.borderLight;

	const [form, setForm] = useState({
		name: business?.name || "",
		category: business?.category || ("food" as any),
		description: business?.description || "",
		address: business?.address || "",
		phone: business?.phone || "",
		deliveryCost: business?.deliveryCost?.toString() || "20",
		prepTimeMinutes: business?.prepTimeMinutes?.toString() || "20",
		minOrder: business?.minOrder?.toString() || "0",
	});
	// Imágenes nuevas elegidas (URI local); si es null se conserva la actual.
	const [logoUri, setLogoUri] = useState<string | null>(null);
	const [coverUri, setCoverUri] = useState<string | null>(null);
	const [removeLogo, setRemoveLogo] = useState(false);
	const [removeCover, setRemoveCover] = useState(false);
	const shownLogo = removeLogo ? null : (logoUri ?? business?.logoUrl);
	const shownCover = removeCover ? null : (coverUri ?? business?.coverUrl);
	const isInactive = business?.status === "inactive";

	const pickImage = async (
		aspect: [number, number],
		onPick: (uri: string) => void,
	) => {
		const { status } =
			await ImagePicker.requestMediaLibraryPermissionsAsync();
		if (status !== "granted") {
			return showDialog({
				title: "Permiso denegado",
				message: "Necesitamos permiso para acceder a tus fotos.",
				intent: "error",
			});
		}
		const result = await ImagePicker.launchImageLibraryAsync({
			mediaTypes: ["images"],
			allowsEditing: true,
			aspect,
			quality: 0.6,
		});
		if (!result.canceled) onPick(result.assets[0].uri);
	};

	const uploadBusinessImage = async (
		uri: string,
		businessId: string,
		kind: "logo" | "cover",
	) => {
		const res = await storage.uploadImage(
			uri,
			"merchants",
			businessId,
			[kind],
			kind,
		);
		if (res.error || !res.url) throw new Error(res.error ?? "Sin URL");
		return `${res.url}?t=${Date.now()}`;
	};

	const handleToggleActive = () => {
		showDialog({
			title: isInactive ? "Reactivar negocio" : "Desactivar negocio",
			message: isInactive
				? "Tu negocio volverá a estar disponible. Podrás abrirlo cuando quieras."
				: "Tu negocio dejará de recibir pedidos y no aparecerá a los clientes. Tu catálogo y tu información se conservan y puedes reactivarlo cuando quieras.",
			intent: isInactive ? "success" : "error",
			type: "options",
			onConfirm: () => {
				(async () => {
					try {
						await setBusinessActive(business.id, isInactive);
						navigation.goBack();
					} catch (error: any) {
						showDialog({
							title: "No se pudo completar",
							message:
								error?.message ??
								"Inténtalo de nuevo en un momento.",
							intent: "error",
						});
					}
				})();
			},
		});
	};

	const handleInputChange = (key: keyof typeof form, value: string) => {
		setForm((prev) => ({ ...prev, [key]: value }));
	};

	const handleSave = async () => {
		// Validaciones (igual para ambos casos)
		const phoneDigits = form.phone.replace(/\D/g, "");
		if (!form.name.trim() || !form.address.trim() || !form.phone.trim()) {
			return showDialog({
				title: "Campos incompletos",
				message:
					"Necesitamos el nombre, dirección y WhatsApp de tu negocio.",
				intent: "error",
			});
		}

		if (phoneDigits.length !== 10) {
			return showDialog({
				title: "Teléfono inválido",
				message: "Escribe tu número a 10 dígitos, sin lada del país.",
				intent: "error",
			});
		}
		const prepTime = Number(form.prepTimeMinutes);
		if (!Number.isInteger(prepTime) || prepTime < 5 || prepTime > 180) {
			return showDialog({
				title: "Tiempo de preparación",
				message: "Escribe un número de minutos entre 5 y 180.",
				intent: "error",
			});
		}
		if (Number.isNaN(Number(form.minOrder)) || Number(form.minOrder) < 0) {
			return showDialog({
				title: "Pedido mínimo",
				message: "El pedido mínimo debe ser 0 o mayor.",
				intent: "error",
			});
		}
		if (
			Number.isNaN(Number(form.deliveryCost)) ||
			Number(form.deliveryCost) < 0
		) {
			return showDialog({
				title: "Error de costo",
				message: "El costo de envío debe ser un número válido.",
				intent: "error",
			});
		}

		try {
			setLoading(true);

			let savedId: string = business?.id;
			let created: { id: string } | undefined;
			if (isEditing) {
				// CASO EDICIÓN
				await updateBusiness(business.id, {
					name: form.name.trim(),
					category: form.category,
					description: form.description.trim(),
					address: form.address.trim(),
					phone: phoneDigits,
					deliveryCost: Number(form.deliveryCost),
					prepTimeMinutes: prepTime,
					minOrder: Number(form.minOrder),
				});
			} else {
				// CASO CREACIÓN DESDE CERO
				created = await registerBusiness({
					name: form.name.trim(),
					category: form.category,
					description: form.description.trim(),
					address: form.address.trim(),
					phone: phoneDigits,
					deliveryCost: Number(form.deliveryCost),
					prepTimeMinutes: prepTime,
					minOrder: Number(form.minOrder),
				});
			}

			if (!isEditing && created) savedId = created.id;

			// Imágenes: se suben ya con el id del negocio y se guardan sus URLs
			if (logoUri || coverUri || removeLogo || removeCover) {
				const images: {
					logoUrl?: string | null;
					coverUrl?: string | null;
				} = {};
				try {
					if (logoUri)
						images.logoUrl = await uploadBusinessImage(
							logoUri,
							savedId,
							"logo",
						);
					if (coverUri)
						images.coverUrl = await uploadBusinessImage(
							coverUri,
							savedId,
							"cover",
						);
					if (removeLogo && !logoUri) {
						images.logoUrl = null;
						await storage.deleteFolder("merchants", savedId, [
							"logo",
						]);
					}
					if (removeCover && !coverUri) {
						images.coverUrl = null;
						await storage.deleteFolder("merchants", savedId, [
							"cover",
						]);
					}
					await updateBusiness(savedId, images);
				} catch (imgError) {
					console.error("Error al subir imágenes:", imgError);
					return showDialog({
						title: "Negocio guardado sin imágenes",
						message:
							"Los datos se guardaron, pero no pudimos subir las imágenes. Edita el negocio para intentarlo de nuevo.",
						intent: "error",
						onConfirm: () => navigation.goBack(),
					});
				}
			}

			showDialog({
				title: isEditing ? "Cambios guardados" : "¡Bienvenido a Coco!",
				message: isEditing
					? "La información se actualizó con éxito."
					: `${form.name} ha sido registrado. Ya puedes configurar tu catálogo.`,
				intent: "success",
				onConfirm: () => navigation.goBack(),
			});
		} catch (error: any) {
			console.error("Error al guardar negocio:", error);
			showDialog({
				title: "Error",
				message: "No pudimos guardar los cambios. Inténtalo de nuevo.",
				intent: "error",
			});
		} finally {
			setLoading(false);
		}
	};

	const categoryItems = Object.entries(BUSINESS_CATEGORY_LABELS).map(
		([id, name]) => ({
			id,
			name,
		}),
	);

	return (
		<View style={{ flex: 1, backgroundColor: colors.backgroundLight }}>
			<ScreenHeader
				title={isEditing ? "Editar Negocio" : "Registrar Negocio"}
				onBack={() => navigation.goBack()}
				fontSizeTitle={FontSize.xl}
			/>

			<KeyboardAwareScrollView
				style={{ flex: 1 }}
				contentContainerStyle={styles.scrollContent}
				keyboardShouldPersistTaps="handled"
				enableOnAndroid={true}
				extraScrollHeight={16}
				showsVerticalScrollIndicator={false}
			>
				<Text style={[styles.headerTitle, { color: textColor }]}>
					{isEditing
						? `Editando ${business.name}`
						: "Cuéntanos sobre tu negocio"}
				</Text>
				<Text style={[styles.headerSub, { color: subTextColor }]}>
					Esta información será visible para tus clientes.
				</Text>

				<Text style={[styles.label, { color: subTextColor }]}>
					Portada y logo
				</Text>
				<TouchableOpacity
					style={[
						styles.cover,
						{
							backgroundColor: colors.surfaceLight,
							borderColor: borderColor,
						},
					]}
					onPress={() =>
						pickImage([16, 9], (uri) => {
							setCoverUri(uri);
							setRemoveCover(false);
						})
					}
					disabled={loading}
					activeOpacity={0.8}
				>
					{shownCover ? (
						<Image
							source={{ uri: shownCover }}
							style={styles.coverImage}
						/>
					) : (
						<View style={styles.imageEmpty}>
							<Ionicons
								name="image-outline"
								size={28}
								color={subTextColor}
							/>
							<Text style={{ color: subTextColor }}>
								Agregar portada
							</Text>
						</View>
					)}
				</TouchableOpacity>
				<TouchableOpacity
					style={[
						styles.logo,
						{
							backgroundColor: colors.surfaceLight,
							borderColor: borderColor,
						},
					]}
					onPress={() =>
						pickImage([1, 1], (uri) => {
							setLogoUri(uri);
							setRemoveLogo(false);
						})
					}
					disabled={loading}
					activeOpacity={0.8}
				>
					{shownLogo ? (
						<Image
							source={{ uri: shownLogo }}
							style={styles.logoImage}
						/>
					) : (
						<Ionicons
							name="storefront-outline"
							size={30}
							color={subTextColor}
						/>
					)}
					<View
						style={[
							styles.logoBadge,
							{ backgroundColor: colors.businessBg },
						]}
					>
						<Ionicons name="camera" size={12} color="#FFFFFF" />
					</View>
				</TouchableOpacity>

				{(shownLogo || shownCover) && (
					<View style={styles.removeRow}>
						{shownLogo && (
							<TouchableOpacity
								onPress={() => {
									setLogoUri(null);
									setRemoveLogo(true);
								}}
							>
								<Text style={{ color: colors.error }}>
									Quitar logo
								</Text>
							</TouchableOpacity>
						)}
						{shownCover && (
							<TouchableOpacity
								onPress={() => {
									setCoverUri(null);
									setRemoveCover(true);
								}}
							>
								<Text style={{ color: colors.error }}>
									Quitar portada
								</Text>
							</TouchableOpacity>
						)}
					</View>
				)}

				<InputField
					label="Nombre comercial"
					placeholder="Ej. Tacos El Pastor"
					value={form.name}
					onChangeText={(text) => handleInputChange("name", text)}
					editable={!loading}
					showLabel={true}
				/>

				<InputField
					label="¿Qué vendes? (Breve reseña)"
					placeholder="Ej. Antojitos mexicanos y aguas frescas"
					value={form.description}
					onChangeText={(text) =>
						handleInputChange("description", text)
					}
					multiline
					editable={!loading}
					showLabel={true}
				/>

				<InputField
					label="Teléfono"
					placeholder="323 123 4567"
					value={form.phone}
					keyboardType="phone-pad"
					onChangeText={(text) => handleInputChange("phone", text)}
					editable={!loading}
					showLabel={true}
				/>

				<View style={styles.divider}>
					<Text style={[styles.label, { color: subTextColor }]}>
						Categoría
					</Text>
					<View style={styles.chipWrapper}>
						{categoryItems.map((item) => {
							const isActive = form.category === item.id;
							return (
								<TouchableOpacity
									key={item.id}
									style={[
										styles.customChip,
										{
											borderColor: borderColor,
											backgroundColor:
												colors.surfaceLight,
										},
										isActive && {
											backgroundColor: colors.businessBg,
											borderColor: colors.businessBg,
										},
									]}
									onPress={() =>
										!loading &&
										handleInputChange("category", item.id)
									}
									disabled={loading}
									activeOpacity={0.7}
								>
									<Text
										style={[
											styles.customChipText,
											{ color: subTextColor },
											isActive && {
												color: "#FFFFFF",
												fontWeight: "600",
											},
										]}
									>
										{item.name}
									</Text>
								</TouchableOpacity>
							);
						})}
					</View>
				</View>

				<InputField
					label="Dirección física"
					placeholder="Ej. Calle Nacional #12, Col. Centro"
					value={form.address}
					onChangeText={(text) => handleInputChange("address", text)}
					editable={!loading}
					showLabel={true}
				/>

				<InputField
					label="Costo de Envío Base (MXN)"
					placeholder="0.00"
					value={form.deliveryCost}
					keyboardType="numeric"
					onChangeText={(text) =>
						handleInputChange("deliveryCost", text)
					}
					editable={!loading}
					showLabel={true}
				/>

				<InputField
					label="Pedido mínimo (MXN, 0 = sin mínimo)"
					placeholder="0"
					value={form.minOrder}
					keyboardType="numeric"
					onChangeText={(text) => handleInputChange("minOrder", text)}
					editable={!loading}
					showLabel={true}
				/>

				<InputField
					label="Tiempo de preparación (minutos)"
					placeholder="20"
					value={form.prepTimeMinutes}
					keyboardType="number-pad"
					onChangeText={(text) =>
						handleInputChange("prepTimeMinutes", text)
					}
					editable={!loading}
					showLabel={true}
				/>

				{isEditing && business.status !== "suspended" && (
					<TouchableOpacity
						style={[
							styles.dangerRow,
							{
								borderColor: isInactive
									? colors.businessBg
									: colors.error,
							},
						]}
						onPress={handleToggleActive}
						disabled={loading}
						activeOpacity={0.7}
					>
						<Ionicons
							name={isInactive ? "play-circle" : "pause-circle"}
							size={22}
							color={
								isInactive ? colors.businessBg : colors.error
							}
						/>
						<Text
							style={{
								color: isInactive
									? colors.businessBg
									: colors.error,
								fontWeight: FontWeight.bold,
							}}
						>
							{isInactive
								? "Reactivar negocio"
								: "Desactivar negocio"}
						</Text>
					</TouchableOpacity>
				)}
			</KeyboardAwareScrollView>
			<View
				style={[
					styles.bottomContainer,
					{
						borderTopColor: borderColor,
						backgroundColor: colors.backgroundLight,
					},
				]}
			>
				<PrimaryButton
					title="Guardar Cambios"
					onPress={handleSave}
					loading={loading}
					marginBottom={Platform.OS === "ios" ? insets.bottom : 12}
				/>
			</View>
		</View>
	);
};

const styles = StyleSheet.create({
	scrollContent: {
		paddingHorizontal: 16,
		paddingBottom: 20,
	},
	headerTitle: {
		fontSize: FontSize.lg,
		fontWeight: "800",
		marginTop: 10,
	},
	headerSub: {
		fontSize: FontSize.md,
		marginBottom: 20,
		marginTop: 4,
	},
	label: {
		fontSize: FontSize.md,
		fontWeight: FontWeight.bold,
		marginBottom: 8,
		marginTop: 15,
	},
	divider: {
		marginVertical: 5,
	},
	bottomContainer: {
		padding: 16,
		borderTopWidth: 1,
	},

	chipWrapper: {
		flexDirection: "row",
		flexWrap: "wrap",
		gap: 8,
		marginTop: 5,
	},
	customChip: {
		paddingVertical: 8,
		paddingHorizontal: 16,
		borderRadius: 20,
		borderWidth: 1,
		// Al usar flex-start evitamos que el chip intente estirarse para llenar espacio
		alignSelf: "flex-start",
	},
	removeRow: {
		flexDirection: "row",
		gap: 20,
		marginTop: 8,
		marginLeft: 16,
	},
	cover: {
		height: 140,
		borderRadius: 12,
		borderWidth: 1,
		overflow: "hidden",
	},
	coverImage: { width: "100%", height: "100%" },
	imageEmpty: {
		flex: 1,
		alignItems: "center",
		justifyContent: "center",
		gap: 4,
	},
	logo: {
		width: 80,
		height: 80,
		borderRadius: 40,
		borderWidth: 1,
		marginTop: -36,
		marginLeft: 16,
		alignItems: "center",
		justifyContent: "center",
	},
	logoImage: { width: "100%", height: "100%", borderRadius: 40 },
	logoBadge: {
		position: "absolute",
		right: 0,
		bottom: 0,
		width: 24,
		height: 24,
		borderRadius: 12,
		alignItems: "center",
		justifyContent: "center",
	},
	dangerRow: {
		flexDirection: "row",
		alignItems: "center",
		justifyContent: "center",
		gap: 8,
		borderWidth: 1,
		borderRadius: 12,
		paddingVertical: 14,
		marginTop: 28,
	},
	customChipText: {
		fontSize: 14,
	},
});
