// src/navigation/AuthStack.tsx
import React, { useState } from "react";
import { LoginScreen } from "@/screens/Start/LoginScreen";
import { ForgotPasswordScreen } from "@coco/shared/screens/ForgotPasswordScreen";
import { ConfirmEmailScreen } from "@coco/shared/screens/ConfirmEmailScreen";
import { RegisterScreen } from "@/screens/Start/RegisterScreen";

interface AuthStackProps {
	isRegistering: boolean;
	setIsRegistering: (value: boolean) => void;
}

export const AuthStack: React.FC<AuthStackProps> = ({
	isRegistering,
	setIsRegistering,
}) => {
	const [isRecovering, setIsRecovering] = useState(false);
	// Correo por confirmar: al registrarse (el correo ya se envió) o al intentar entrar sin confirmar (se reenvía).
	const [confirming, setConfirming] = useState<{ email: string; password: string; resend: boolean } | null>(null);

	if (confirming) {
		return (
			<ConfirmEmailScreen
				role="business"
				email={confirming.email}
					password={confirming.password}
				resendOnMount={confirming.resend}
				onBack={() => {
					setConfirming(null);
					setIsRegistering(false);
				}}
			/>
		);
	}

	if (isRecovering) {
		return <ForgotPasswordScreen role="business" onBack={() => setIsRecovering(false)} />;
	}

	if (isRegistering) {
		return <RegisterScreen
				onBack={() => setIsRegistering(false)}
				onConfirmEmail={(email, password) => setConfirming({ email, password, resend: false })}
			/>;
	}

	return (
		<LoginScreen
			onRegister={() => setIsRegistering(true)}
			onForgotPassword={() => setIsRecovering(true)}
			onConfirmEmail={(email, password) => setConfirming({ email, password, resend: true })}
		/>
	);
};
