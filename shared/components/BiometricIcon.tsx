import { Ionicons, MaterialCommunityIcons } from "@expo/vector-icons";
import { useBiometricKind } from "@coco/shared/hooks/useBiometricLock";

/** Ícono del desbloqueo biométrico: rostro con Face ID (solo iOS) y huella en los demás casos. */
export const BiometricIcon = ({ size, color }: { size: number; color: string }) =>
	useBiometricKind() === "face" ? (
		<MaterialCommunityIcons name="face-recognition" size={size} color={color} />
	) : (
		<Ionicons name="finger-print" size={size} color={color} />
	);
