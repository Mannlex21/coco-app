// Web: el navegador ya acerca el campo enfocado, y RNW no tiene `TextInput.State.currentlyFocusedInput`.
import type { Ref } from "react";
import { ScrollView, type ScrollViewInstance, type ScrollViewProps } from "react-native";

export const FormScrollView = ({ coveredBottom, ...props }: ScrollViewProps & { ref?: Ref<ScrollViewInstance>; coveredBottom?: number }) => (
	<ScrollView {...props} />
);
