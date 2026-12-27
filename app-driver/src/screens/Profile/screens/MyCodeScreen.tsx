import { useState } from "react";
import {
	View,
	StyleSheet,
	Share,
} from "react-native";
import { Text } from "@coco/shared/components/Typography";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useTheme } from "@coco/shared/hooks/useTheme";
import { useDialog } from "@coco/shared/providers";
import {
	BorderRadius,
	FontSize,
	FontWeight,
	Spacing,
} from "@coco/shared/config/theme";
import { PrimaryButton, ScreenHeader, SecondaryButton } from "@coco/shared/components";
import { useDriverActions } from "@/hooks/useDriverActions";
import { StickyFooter, useNotice } from "@coco/shared/components/StickyFooter";
import { useIsTablet } from "@coco/shared/hooks/useIsTablet";

export const MyCodeScreen = ({ navigation }: any) => {
	const { colors } = useTheme();
	const insets = useSafeAreaInsets();
	const { showDialog } = useDialog();
	const { generateCode } = useDriverActions();
	const [code, setCode] = useState<string | null>(null);
	const [loading, setLoading] = useState(false);
	const tablet = useIsTablet();
	const notice = useNotice();

	const handleGenerate = async () => {
		setLoading(true);
		try {
			setCode(await generateCode());
		} catch (error: any) {
			showDialog({
				title: "No se pudo generar",
				message: error?.message ?? "Inténtalo de nuevo.",
				intent: "error",
			});
		} finally {
			setLoading(false);
		}
	};

	const handleShare = () =>
		code &&
		Share.share({
			message: `Mi código de repartidor en Coco es ${code}. Escríbelo en Perfil → Mis repartidores → Agregar. Vale 24 horas.`,
		});

	const buttons = (
		<View style={styles.buttons}>
			{code && (
				<SecondaryButton title="Compartir" onPress={handleShare} style={styles.flex} />
			)}
			<PrimaryButton
				title={code ? "Generar otro" : "Generar código"}
				onPress={handleGenerate}
				loading={loading}
				style={styles.flex}
			/>
		</View>
	);

	return (
		<View style={{ flex: 1, backgroundColor: colors.backgroundLight }}>
			<ScreenHeader
				step
				title="Mi código"
				onBack={() => navigation.goBack()}
				fontSizeTitle={FontSize.xl}
			/>
			<View style={styles.content}>
				<Text style={{ color: colors.textSecondaryLight }}>
					Dale este código al dueño de un negocio para que te agregue
					como su repartidor. Después te llegará una invitación que
					debes aceptar.
				</Text>

				<View
					style={[
						styles.codeBox,
						{
							backgroundColor: colors.surfaceLight,
							borderColor: colors.borderLight,
						},
					]}
				>
					<Text
						style={[
							styles.code,
							{
								color: code
									? colors.textPrimaryLight
									: colors.textSecondaryLight,
							},
						]}
						selectable
					>
						{code ?? "· · · · · · · ·"}
					</Text>
				</View>

				<Text
					style={{
						color: colors.textSecondaryLight,
						fontSize: FontSize.sm,
					}}
				>
					El código sirve una sola vez y vence en 24 horas. Al generar
					uno nuevo, el anterior deja de funcionar.
				</Text>

				{!tablet && <View style={{ marginBottom: insets.bottom }}>{buttons}</View>}
			</View>
			{tablet && (
				<View style={styles.footer}>
					<StickyFooter notice={notice} bar>
						{buttons}
					</StickyFooter>
				</View>
			)}
		</View>
	);
};

const styles = StyleSheet.create({
	content: { padding: Spacing.md, gap: Spacing.md },
	buttons: { flexDirection: "row", justifyContent: "center", gap: Spacing.sm, width: "100%", maxWidth: 420, alignSelf: "center" },
	flex: { flex: 1 },
	footer: { marginTop: "auto" },
	codeBox: {
		borderRadius: BorderRadius.lg,
		borderWidth: 1,
		alignItems: "center",
		paddingVertical: Spacing.xl,
	},
	code: {
		fontSize: FontSize.hero,
		fontWeight: FontWeight.black,
		letterSpacing: 4,
	},
});
