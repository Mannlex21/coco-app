// src/navigation/AuthStack.tsx
import React, { useState } from "react";
import { LoginScreen } from "@/screens/Start/LoginScreen";
import { ForgotPasswordScreen } from "@coco/shared/screens/ForgotPasswordScreen";
import { ConfirmEmailScreen } from "@coco/shared/screens/ConfirmEmailScreen";
import { RegisterScreen } from "@coco/shared/screens/RegisterScreen";
import { useTheme } from "@coco/shared/hooks/useTheme";
import { AuthFrame, AuthHeader } from "@coco/shared/components/AuthFrame";
import { useIsTablet, useIsWide } from "@coco/shared/hooks/useIsTablet";

export const AuthStack: React.FC = () => {
	const [isRegistering, setIsRegistering] = useState(false);
	const { colors } = useTheme();
	// En tablet y computadora la marca va a un lado (horizontal) o encima del formulario.
	const isTablet = useIsTablet();
	const wide = useIsWide();
	const [isRecovering, setIsRecovering] = useState(false);
	// Correo por confirmar: al registrarse (el correo ya se envió) o al intentar entrar sin confirmar (se reenvía).
	const [confirming, setConfirming] = useState<{ email: string; password: string; resend: boolean } | null>(null);

	if (confirming) {
		return (
			<AuthFrame role="business">
				<ConfirmEmailScreen
					role="business"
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
			<AuthFrame role="business">
				<ForgotPasswordScreen role="business" hideBrand={wide} onBack={() => setIsRecovering(false)} />
			</AuthFrame>
		);
	}

	return (
		<AuthFrame role="business">
			{isRegistering ? (
				<RegisterScreen
					role="business"
					color={colors.businessBg}
					onBack={() => setIsRegistering(false)}
					onConfirmEmail={(email, password) => setConfirming({ email, password, resend: false })}
					header={isTablet ? <AuthHeader role="business" title="Crear cuenta" /> : undefined}
				/>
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
