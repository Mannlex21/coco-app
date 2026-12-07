import React, { useState } from "react";
import { LoginScreen } from "@/screens/Start/LoginScreen";
import { ForgotPasswordScreen } from "@coco/shared/screens/ForgotPasswordScreen";

export const AuthStack: React.FC = () => {
	const [isRecovering, setIsRecovering] = useState(false);

	if (isRecovering) {
		return <ForgotPasswordScreen role="admin" onBack={() => setIsRecovering(false)} />;
	}
	return <LoginScreen onForgotPassword={() => setIsRecovering(true)} />;
};
