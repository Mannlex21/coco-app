import { StickyFooter } from "@coco/shared/components/StickyFooter";
import { SoftKeyboardAvoidingView } from "@coco/shared/components/SoftKeyboardAvoidingView";
import { useFormErrors } from "@coco/shared/hooks/useFormErrors";
import { useEffect, useState } from "react";
import {
	View,
	StyleSheet,
	ScrollView,
	TouchableOpacity,
} from "react-native";
import { Text } from "@coco/shared/components/Typography";
import { useNavigation } from "@react-navigation/native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useTheme } from "@coco/shared/hooks/useTheme";
import {
	useBusinessDrivers,
	type OtherBusinessDriver,
} from "@coco/shared/hooks/supabase/useBusinessDrivers";
import { useDialog } from "@coco/shared/providers";
import { useFormKeys } from "@coco/shared/hooks/useFormKeys";
import {
	BorderRadius,
	FontSize,
	FontWeight,
	Spacing,
} from "@coco/shared/config/theme";
import {
	InputField,
	PrimaryButton,
	ScreenHeader,
} from "@coco/shared/components";

const CODE_LENGTH = 8;

// El código viaja como 8 caracteres hexadecimales; se muestra como XXXX-XXXX.
const formatCode = (raw: string) => {
	const clean = raw
		.replace(/[^0-9a-fA-F]/g, "")
		.toUpperCase()
		.slice(0, CODE_LENGTH);
	return clean.length > 4 ? `${clean.slice(0, 4)}-${clean.slice(4)}` : clean;
};

export const DriverAddScreen = () => {
	const { colors } = useTheme();
	const navigation = useNavigation();
	const insets = useSafeAreaInsets();
	const { showDialog } = useDialog();
	const keys = useFormKeys();
	const validation = useFormErrors();
	const { inviteByCode, fetchOtherDrivers, inviteExisting } =
		useBusinessDrivers();

	const [code, setCode] = useState("");
	const [sending, setSending] = useState(false);

	const isComplete = code.replace("-", "").length === CODE_LENGTH;
	const { errorOf, validate } = validation.check({ code: !isComplete && "El código tiene 8 caracteres" });

	const [others, setOthers] = useState<OtherBusinessDriver[]>([]);

	useEffect(() => {
		fetchOtherDrivers()
			.then(setOthers)
			.catch((err) =>
				console.error("Error fetching other drivers:", err),
			);
	}, [fetchOtherDrivers]);

	const submit = async (invite: () => Promise<void>) => {
		setSending(true);
		try {
			await invite();
			navigation.goBack();
			showDialog({
				title: "Invitación enviada",
				message:
					"El repartidor debe aceptarla en su app. Cuando lo haga, podrás asignarle pedidos.",
				intent: "success",
			});
		} catch (err: any) {
			validation.notice.show("error", err?.message || "No se pudo agregar. Inténtalo de nuevo.");
		} finally {
			setSending(false);
		}
	};

	const handleSend = () => {
		if (validate()) submit(() => inviteByCode(code));
	};

	return (
		<SoftKeyboardAvoidingView
			style={[
				styles.container,
				{ backgroundColor: colors.backgroundLight },
			]}
		>
			<View
				style={{
					borderBottomWidth: StyleSheet.hairlineWidth,
					borderBottomColor: colors.borderLight,
				}}
			>
				<ScreenHeader
					title="Agregar repartidor"
					onBack={() => navigation.goBack()}
					fontSizeTitle={FontSize.xl}
				/>
			</View>

			<ScrollView
				contentContainerStyle={[
					styles.content,
					{ paddingBottom: insets.bottom + Spacing.lg },
				]}
				keyboardShouldPersistTaps="handled"
			>
				<Text
					style={[
						styles.subtitle,
						{ color: colors.textSecondaryLight },
					]}
				>
					Tu repartidor debe tener una cuenta en la app de
					repartidores y generar un código desde ahí. Escríbelo aquí
					para enviarle la invitación; hasta que la acepte no podrás
					asignarle pedidos.
				</Text>

				<InputField
					label="Código del repartidor"
					value={code}
					onChangeText={(text) => setCode(formatCode(text))}
					placeholder="A1B2-C3D4"
					autoCapitalize="characters"
					autoCorrect={false}
					maxLength={9}
					error={errorOf("code")}
					{...keys.last(0)}
				/>


				{others.length > 0 && (
					<View style={styles.othersSection}>
						<Text
							style={[
								styles.othersTitle,
								{ color: colors.businessBg },
							]}
						>
							De mis otros negocios
						</Text>
						<Text
							style={[
								styles.othersHint,
								{ color: colors.textSecondaryLight },
							]}
						>
							Sin código. El repartidor también deberá aceptar la
							invitación a este negocio.
						</Text>
						{others.map((d) => (
							<View
								key={d.driverId}
								style={[
									styles.otherRow,
									{
										backgroundColor: colors.inputBg,
										borderColor: colors.borderLight,
									},
								]}
							>
								<View style={styles.otherText}>
									<Text
										style={[
											styles.otherName,
											{ color: colors.textPrimaryLight },
										]}
										numberOfLines={1}
									>
										{d.name}
									</Text>
									<Text
										style={[
											styles.otherMeta,
											{
												color: colors.textSecondaryLight,
											},
										]}
										numberOfLines={1}
									>
										Repartidor en {d.businessName}
									</Text>
								</View>
								<TouchableOpacity
									style={[
										styles.inviteButton,
										{ backgroundColor: colors.businessBg },
										sending && { opacity: 0.6 },
									]}
									onPress={() =>
										submit(() => inviteExisting(d.driverId))
									}
									disabled={sending}
									activeOpacity={0.8}
								>
									<Text
										style={[
											styles.inviteButtonText,
											{ color: colors.textOnPrimary },
										]}
									>
										Invitar
									</Text>
								</TouchableOpacity>
							</View>
						))}
					</View>
				)}
			</ScrollView>
			<StickyFooter notice={validation.notice} bar>
				<PrimaryButton
					title="Enviar invitación"
					onPress={handleSend}
					loading={sending}
					style={styles.button}
				/>
			</StickyFooter>
		</SoftKeyboardAvoidingView>
	);
};

const styles = StyleSheet.create({
	container: { flex: 1 },
	content: {
		paddingHorizontal: Spacing.lg,
		paddingTop: Spacing.lg,
	},
	subtitle: {
		fontSize: FontSize.md,
		lineHeight: 22,
		marginBottom: Spacing.xl,
	},
	button: { marginTop: Spacing.xl },
	othersSection: { marginTop: Spacing.xl * 1.5 },
	othersTitle: {
		fontSize: FontSize.sm,
		fontWeight: FontWeight.bold,
		textTransform: "uppercase",
		paddingLeft: Spacing.xs,
	},
	othersHint: {
		fontSize: FontSize.sm,
		marginTop: Spacing.xs,
		marginBottom: Spacing.md,
		paddingLeft: Spacing.xs,
	},
	otherRow: {
		flexDirection: "row",
		alignItems: "center",
		padding: Spacing.md,
		borderRadius: BorderRadius.md,
		borderWidth: 1,
		marginBottom: Spacing.sm,
	},
	otherText: { flex: 1 },
	otherName: {
		fontSize: FontSize.md,
		fontWeight: FontWeight.semibold,
	},
	otherMeta: { fontSize: FontSize.sm, marginTop: 2 },
	inviteButton: {
		borderRadius: BorderRadius.sm,
		paddingHorizontal: Spacing.md,
		paddingVertical: Spacing.sm,
		marginLeft: Spacing.md,
	},
	inviteButtonText: {
		fontSize: FontSize.sm,
		fontWeight: FontWeight.bold,
	},
});
