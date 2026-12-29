import { useEffect } from "react";
import { Dimensions, Platform } from "react-native";
import * as ScreenOrientation from "expo-screen-orientation";

/** Los teléfonos van en vertical salvo donde se pida girar (mesas y cocina); las tablets giran siempre. */
export const lockPhonePortrait = () => {
	const { width, height } = Dimensions.get("screen");
	if (Platform.OS === "web" || Math.min(width, height) >= 600) return;
	ScreenOrientation.lockAsync(ScreenOrientation.OrientationLock.PORTRAIT_UP).catch(() => {});
};

/** Deja girar el teléfono mientras la pantalla está a la vista. */
export const useRotation = (active = true) => {
	useEffect(() => {
		if (!active || Platform.OS === "web") return;
		ScreenOrientation.unlockAsync().catch(() => {});
		return lockPhonePortrait;
	}, [active]);
};
