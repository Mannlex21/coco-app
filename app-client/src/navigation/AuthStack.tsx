// src/navigation/AuthStack.tsx
import React, { useState } from "react";
import { LoginScreen } from "@/screens/Start/LoginScreen";
import { ForgotPasswordScreen } from "@coco/shared/screens/ForgotPasswordScreen";
import { ConfirmEmailScreen } from "@coco/shared/screens/ConfirmEmailScreen";
import { RegisterScreen } from "@coco/shared/screens/RegisterScreen";
import { useTheme } from "@coco/shared/hooks/useTheme";
import { LegalScreen } from "@coco/shared/screens/LegalScreen";
import { Text } from "@coco/shared/components/Typography";
import { FontSize, FontWeight, Spacing } from "@coco/shared/config/theme";
import { useIsTablet, useIsWide } from "@coco/shared/hooks/useIsTablet";
import { AuthFrame, AuthHeader } from "@coco/shared/components/AuthFrame";
import { StyleSheet, View } from "react-native";

export const AuthStack: React.FC = () => {
	const [isRegistering, setIsRegistering] = useState(false);
	const { colors } = useTheme();
	const isTablet = useIsTablet();
	const wide = useIsWide();
	// Términos o aviso abiertos desde el registro, encima de él para no perder lo escrito.
	const [legal, setLegal] = useState<"terms" | "privacy" | null>(null);
	const [isRecovering, setIsRecovering] = useState(false);
	// Correo por confirmar: al registrarse (el correo ya se envió) o al intentar entrar sin confirmar (se reenvía).
	const [confirming, setConfirming] = useState<{ email: string; password: string; resend: boolean } | null>(null);

	if (confirming) {
		return (
			<AuthFrame role="client">
				<ConfirmEmailScreen
					role="client"
					hideBrand={wide}
					email={confirming.email}
					password={confirming.password}
					resendOnMount={confirming.resend}
					onBack={() => {
						setConfirming(null);
						setIsRegistering(false);
					}}
				/>
			</AuthFrame>
		);
	}

	if (isRecovering) {
		return (
			<AuthFrame role="client">
				<ForgotPasswordScreen role="client" hideBrand={wide} onBack={() => setIsRecovering(false)} />
			</AuthFrame>
		);
	}

	const link = (kind: "terms" | "privacy", label: string) => (
		<Text accessibilityRole="link" onPress={() => setLegal(kind)} style={[styles.legalLink, { color: colors.clientBg }]}>
			{label}
		</Text>
	);

	return (
		<AuthFrame role="client">
			{isRegistering ? (
				<View style={styles.fill}>
					<RegisterScreen
						role="client"
						color={colors.clientBg}
						onBack={() => setIsRegistering(false)}
						onConfirmEmail={(email, password) => setConfirming({ email, password, resend: false })}
						header={isTablet ? <AuthHeader role="client" title="Crear cuenta" /> : undefined}
						footer={
							isTablet && (
								<Text style={[styles.legal, { color: colors.textSecondaryLight }]}>
									Al crear tu cuenta aceptas los {link("terms", "Términos")} y el {link("privacy", "Aviso de privacidad")}.
								</Text>
							)
						}
					/>
					{legal && (
						<View style={StyleSheet.absoluteFill}>
							<LegalScreen route={{ params: { kind: legal, role: "client" } }} navigation={{ goBack: () => setLegal(null) }} />
						</View>
					)}
				</View>
			) : (
				<LoginScreen
					onRegister={() => setIsRegistering(true)}
					onForgotPassword={() => setIsRecovering(true)}
					onConfirmEmail={(email, password) => setConfirming({ email, password, resend: true })}
				/>
			)}
		</AuthFrame>
	);
};

const styles = StyleSheet.create({
	fill: { flex: 1 },
	legal: { fontSize: FontSize.sm, textAlign: "center", marginTop: Spacing.md },
	legalLink: { fontWeight: FontWeight.bold },
});
