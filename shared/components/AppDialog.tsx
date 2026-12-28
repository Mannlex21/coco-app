import React from "react";
import {
	View,
	TouchableOpacity,
	StyleSheet,
} from "react-native";
import { fitButtonText, Text } from "@coco/shared/components/Typography";
import {
	BorderRadius,
	FontSize,
	FontWeight,
	Shadow,
	Spacing,
} from "../config/theme";
import { useTheme } from "@coco/shared/hooks/useTheme";
import { useRoleColor } from "@coco/shared/hooks/useRoleColor";
import { AnimatedModal } from "./AnimatedModal";

interface AppDialogProps {
	visible: boolean;
	onClose: () => void;
	title: string;
	message: string;
	type?: "info" | "options";
	intent?: "primary" | "success" | "warning" | "error" | "info";
	confirmText?: string;
	cancelText?: string;
	onConfirm: () => void;
}

export const AppDialog = ({
	visible,
	onClose,
	title,
	message,
	type = "info",
	intent = "primary",
	confirmText = "Aceptar",
	cancelText = "Cancelar",
	onConfirm,
}: AppDialogProps) => {
	const { colors } = useTheme();
	const accent = useRoleColor();

	const handleClose = () => {
		onClose(); // Cierre directo y desmontado inmediato
	};

	const handleConfirm = () => {
		onConfirm();
		onClose();
	};

	const getConfirmColor = () => {
		switch (intent) {
			case "success":
				return colors.success;
			case "warning":
				return colors.warning;
			case "error":
				return colors.error;
			case "info":
				return colors.info;
			default:
				return accent;
		}
	};

	const confirmBgColor = getConfirmColor();
	// Con textos largos ("Vaciar y agregar") dos botones lado a lado se parten en dos líneas:
	// se apilan con la acción principal arriba.
	const stacked = type === "options" && confirmText.length + cancelText.length > 22;

	return (
		<AnimatedModal
			visible={visible}
			onRequestClose={handleClose}
			variant="center"
			dismissOnBackdrop={type === "info"}
		>
			<View
				style={[
					styles.alertContainer,
					{ backgroundColor: colors.surfaceLight, borderColor: colors.borderStrong },
				]}
			>
				<View style={styles.header}>
					<Text
						style={[
							styles.title,
							{ color: colors.textPrimaryLight },
						]}
					>
						{title}
					</Text>
					<Text
						style={[
							styles.message,
							{ color: colors.textSecondaryLight },
						]}
					>
						{message}
					</Text>
				</View>

				<View
					style={[
						styles.footer,
						type === "info"
							? styles.footerVertical
							: stacked
								? styles.footerStacked
								: styles.footerHorizontal,
					]}
				>
					{type === "options" && (
						<TouchableOpacity
							style={[
								styles.btn,
								stacked ? styles.stackedBtn : styles.flexBtn,
								{
									backgroundColor: colors.backgroundLight,
									borderColor: colors.borderLight,
									borderWidth: 1,
									borderRadius: BorderRadius.md,
								},
							]}
							onPress={handleClose}
							activeOpacity={0.7}
						>
							<Text
							{...fitButtonText(cancelText)}
								style={[
									styles.btnText,
									{
										color: colors.textPrimaryLight,
									},
								]}
							>
								{cancelText}
							</Text>
						</TouchableOpacity>
					)}

					<TouchableOpacity
						style={[
							styles.btn,
							type === "options"
								? stacked
									? styles.stackedBtn
									: styles.flexBtn
								: styles.infoBtn,
							{
								backgroundColor: confirmBgColor,
								borderRadius: BorderRadius.md,
							},
						]}
						onPress={handleConfirm}
						activeOpacity={0.7}
					>
						<Text
							{...fitButtonText(confirmText)}
							style={[
								styles.btnText,
								{ color: confirmBgColor === colors.error ? colors.textOnStrong : colors.textOnPrimary },
							]}
						>
							{confirmText}
						</Text>
					</TouchableOpacity>
				</View>
			</View>
		</AnimatedModal>
	);
};

const styles = StyleSheet.create({
	alertContainer: {
		width: "100%",
		maxWidth: 340,
		borderRadius: BorderRadius.lg,
		padding: Spacing.lg,
		borderWidth: 1,
		...Shadow.md,
	},
	header: {
		alignItems: "flex-start",
		marginBottom: Spacing.lg,
	},
	title: {
		fontSize: FontSize.md,
		fontWeight: FontWeight.bold,
		textAlign: "left",
		marginBottom: Spacing.sm,
	},
	message: {
		fontSize: FontSize.sm,
		textAlign: "left",
		lineHeight: 20,
	},
	footer: {
		gap: Spacing.sm,
	},
	footerHorizontal: {
		flexDirection: "row",
		justifyContent: "space-between",
	},
	footerStacked: {
		flexDirection: "column-reverse",
	},
	footerVertical: {
		flexDirection: "column",
		alignItems: "center",
	},
	btn: {
		minHeight: 44,
		justifyContent: "center",
		alignItems: "center",
		paddingVertical: Spacing.sm,
		paddingHorizontal: Spacing.md,
	},
	flexBtn: {
		flex: 1,
	},
	stackedBtn: {
		alignSelf: "stretch",
	},
	infoBtn: {
		minWidth: 120,
		alignSelf: "center",
	},
	btnText: {
		fontSize: FontSize.sm,
		fontWeight: FontWeight.semibold,
		textAlign: "center",
	},
});
