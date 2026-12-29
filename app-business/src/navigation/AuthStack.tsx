import { Platform } from "react-native";
// src/navigation/AuthStack.tsx
import React, { useEffect, useState } from "react";
import { KitchenScreen } from "@/screens/Kitchen/KitchenScreen";
import { isKitchenOpen, setKitchenOpen } from "@/screens/Kitchen/pairing";
import { LoginScreen } from "@/screens/Start/LoginScreen";
import { ForgotPasswordScreen } from "@coco/shared/screens/ForgotPasswordScreen";
import { ConfirmEmailScreen } from "@coco/shared/screens/ConfirmEmailScreen";
import { RegisterScreen } from "@coco/shared/screens/RegisterScreen";
import { useTheme } from "@coco/shared/hooks/useTheme";
import { AuthFrame, AuthHeader } from "@coco/shared/components/AuthFrame";
import { useIsTablet, useIsWide } from "@coco/shared/hooks/useIsTablet";

/** Web: la cocina vive en `/link`, que no atiende sesiones; en el acceso la quitaría un inicio de sesión en otra pestaña. */
const toKitchenPage = () => window.location.replace(`${process.env.EXPO_BASE_URL ?? ""}/link?acceso`);

export const AuthStack: React.FC = () => {
	const [isRegistering, setIsRegistering] = useState(false);
	const { colors } = useTheme();
	// En tablet y computadora la marca va a un lado (horizontal) o encima del formulario.
	const isTablet = useIsTablet();
	const wide = useIsWide();
	const [isRecovering, setIsRecovering] = useState(false);
	// Correo por confirmar: al registrarse (el correo ya se envió) o al intentar entrar sin confirmar (se reenvía).
	const [confirming, setConfirming] = useState<{ email: string; password: string; resend: boolean } | null>(null);
	// Aparato puesto como cocina sin cuenta: al reabrir la app vuelve ahí.
	const [kitchen, setKitchen] = useState(false);
	useEffect(() => {
		isKitchenOpen().then((open) => (open && Platform.OS === "web" ? toKitchenPage() : setKitchen(open)));
	}, []);
	const toKitchen = (open: boolean) => {
		void setKitchenOpen(open);
		if (open && Platform.OS === "web") return toKitchenPage();
		setKitchen(open);
	};

	if (kitchen) return <KitchenScreen onExit={() => toKitchen(false)} />;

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
					onKitchen={() => toKitchen(true)}
					onForgotPassword={() => setIsRecovering(true)}
					onConfirmEmail={(email, password) => setConfirming({ email, password, resend: true })}
				/>
			)}
		</AuthFrame>
	);
};
