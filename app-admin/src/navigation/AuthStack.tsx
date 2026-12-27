import React, { useEffect, useState } from "react";
import { LoginScreen } from "@/screens/Start/LoginScreen";
import { RegisterScreen } from "@coco/shared/screens/RegisterScreen";
import { useTheme } from "@coco/shared/hooks/useTheme";
import { AuthFrame, AuthHeader } from "@coco/shared/components/AuthFrame";
import { useIsTablet, useIsWide } from "@coco/shared/hooks/useIsTablet";
import { ForgotPasswordScreen } from "@coco/shared/screens/ForgotPasswordScreen";
import { ConfirmEmailScreen } from "@coco/shared/screens/ConfirmEmailScreen";
import { useAppStore } from "@coco/shared/hooks/useAppStore";

export const AuthStack: React.FC = () => {
	const [isRecovering, setIsRecovering] = useState(false);
	const [isRegistering, setIsRegistering] = useState(false);
	// Correo por confirmar: al registrarse (el correo ya se envió) o al intentar entrar sin confirmar (se reenvía).
	const [confirming, setConfirming] = useState<{ email: string; password: string; resend: boolean } | null>(null);
	const authError = useAppStore((s) => s.authError);
	const { colors } = useTheme();
	// En tablet y computadora la marca va a un lado (horizontal) o encima del formulario.
	const isTablet = useIsTablet();
	const wide = useIsWide();

	// Confirmado el correo la app entra sola; si la cuenta no tiene acceso, se cierra la sesión con un motivo
	// (solicitud enviada, rechazada...). Se sale de la espera para que el aviso se vea en el acceso y no se reintente.
	useEffect(() => {
		if (authError) {
			setConfirming(null);
			setIsRegistering(false);
		}
	}, [authError]);

	if (confirming) {
		return (
			<AuthFrame role="admin">
				<ConfirmEmailScreen
					role="admin"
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
			<AuthFrame role="admin">
				<ForgotPasswordScreen role="admin" hideBrand={wide} onBack={() => setIsRecovering(false)} />
			</AuthFrame>
		);
	}

	return (
		<AuthFrame role="admin">
			{isRegistering ? (
				<RegisterScreen
					color={colors.adminBg}
					onBack={() => setIsRegistering(false)}
					onConfirmEmail={(email, password) => setConfirming({ email, password, resend: false })}
					header={isTablet ? <AuthHeader role="admin" title="Crear cuenta" /> : undefined}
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
