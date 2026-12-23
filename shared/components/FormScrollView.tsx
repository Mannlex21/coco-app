import { useCallback, useImperativeHandle, useRef, type Ref } from "react";
import { ScrollView, TextInput, type LayoutChangeEvent, type NativeScrollEvent, type NativeSyntheticEvent, type ScrollViewInstance, type ScrollViewProps } from "react-native";
import { RevealInputContext } from "@coco/shared/components/KeyboardRoot";

/** Aire sobre el campo (su etiqueta) y debajo (su renglón de error). */
const ABOVE = 40;
const BELOW = 32;

/**
 * Scroll de un formulario. Va dentro de `SoftKeyboardAvoidingView`, que es quien lo encoge con el teclado; esto solo
 * mueve lo justo para que el campo enfocado se vea (al encogerse o al pasar de un campo a otro). Si ya se ve no se mueve
 * nada, y al cerrar el teclado se queda donde estaba.
 */
export const FormScrollView = ({ ref, onLayout, onScroll, ...props }: ScrollViewProps & { ref?: Ref<ScrollViewInstance> }) => {
	const scroll = useRef<ScrollViewInstance>(null);
	const offset = useRef(0);
	const height = useRef(0);
	useImperativeHandle(ref, () => scroll.current!, []);

	const reveal = useCallback(() => {
		// En el siguiente cuadro: al enfocar, el campo todavía no figura como enfocado.
		requestAnimationFrame(() => {
			const input = TextInput.State.currentlyFocusedInput();
			const content = scroll.current?.getInnerViewRef?.();
			if (!input || !content || !height.current) return;
			input.measureLayout(
				content,
				(_x, y, _width, inputHeight) => {
					const top = Math.max(y - ABOVE, 0);
					const bottom = y + inputHeight + BELOW;
					if (top < offset.current) scroll.current?.scrollTo({ y: top, animated: true });
					else if (bottom > offset.current + height.current) {
						scroll.current?.scrollTo({ y: Math.min(bottom - height.current, top), animated: true });
					}
				},
				// El campo enfocado no está dentro de este scroll.
				() => {},
			);
		});
	}, []);

	return (
		<RevealInputContext.Provider value={reveal}>
			<ScrollView
				ref={scroll}
				scrollEventThrottle={16}
				{...props}
				onLayout={(e: LayoutChangeEvent) => {
					height.current = e.nativeEvent.layout.height;
					reveal();
					onLayout?.(e);
				}}
				onScroll={(e: NativeSyntheticEvent<NativeScrollEvent>) => {
					offset.current = e.nativeEvent.contentOffset.y;
					onScroll?.(e);
				}}
			/>
		</RevealInputContext.Provider>
	);
};
