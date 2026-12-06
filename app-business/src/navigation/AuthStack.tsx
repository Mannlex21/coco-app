// src/navigation/AuthStack.tsx
import React, { useState } from "react";
import { LoginScreen } from "@/screens/Start/LoginScreen";
import { ForgotPasswordScreen } from "@/screens/Start/ForgotPasswordScreen";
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

	if (isRecovering) {
		return <ForgotPasswordScreen onBack={() => setIsRecovering(false)} />;
	}

	if (isRegistering) {
		return <RegisterScreen onBack={() => setIsRegistering(false)} />;
	}

	return (
		<LoginScreen
			onRegister={() => setIsRegistering(true)}
			onForgotPassword={() => setIsRecovering(true)}
		/>
	);
};
