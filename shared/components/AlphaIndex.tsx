import { useMemo, useRef, useState } from "react";
import { PanResponder, StyleSheet, View } from "react-native";
import { Text } from "@coco/shared/components/Typography";
import { BorderRadius, FontSize, FontWeight } from "@coco/shared/config/theme";
import { useTheme } from "@coco/shared/hooks/useTheme";

interface Props {
	letters: string[];
	/** Se llama al tocar o arrastrar sobre una letra. */
	onSelect: (letter: string) => void;
}

const MAX_LETTER_HEIGHT = 24;

/** Tira vertical de letras al borde derecho, como en Contactos: tocar o deslizar lleva directo a esa letra. */
export const AlphaIndex = ({ letters, onSelect }: Props) => {
	const { colors } = useTheme();
	// Alto disponible para la tira: las letras se reparten en él (hasta un máximo) y la tira queda centrada.
	const [available, setAvailable] = useState(0);
	const letterHeight = available > 0 ? Math.min(MAX_LETTER_HEIGHT, available / Math.max(1, letters.length)) : MAX_LETTER_HEIGHT;
	const height = letterHeight * letters.length;
	const [active, setActive] = useState<string | null>(null);
	const last = useRef<string | null>(null);
	const state = useRef({ letters, height, onSelect });
	state.current = { letters, height, onSelect };

	const pick = (y: number) => {
		const { letters: ls, height: h, onSelect: select } = state.current;
		if (!ls.length || h <= 0) return;
		const letter = ls[Math.min(ls.length - 1, Math.max(0, Math.floor((y / h) * ls.length)))];
		setActive(letter);
		if (letter !== last.current) {
			last.current = letter;
			select(letter);
		}
	};
	const end = () => {
		last.current = null;
		setActive(null);
	};

	const responder = useMemo(
		() =>
			PanResponder.create({
				onStartShouldSetPanResponder: () => true,
				onMoveShouldSetPanResponder: () => true,
				onPanResponderTerminationRequest: () => false,
				onPanResponderGrant: (e) => pick(e.nativeEvent.locationY),
				onPanResponderMove: (e) => pick(e.nativeEvent.locationY),
				onPanResponderRelease: end,
				onPanResponderTerminate: end,
			}),
		// eslint-disable-next-line react-hooks/exhaustive-deps
		[],
	);

	return (
		<>
			<View style={styles.wrap} pointerEvents="box-none" onLayout={(e) => setAvailable(e.nativeEvent.layout.height - 16)}>
				<View
					{...responder.panHandlers}
					style={[styles.strip, { height }]}
					accessibilityLabel="Índice alfabético"
				>
					{letters.map((l) => (
						<View key={l} pointerEvents="none" style={[styles.letter, { height: letterHeight }]}>
							<Text style={[styles.text, { color: active === l ? colors.businessBg : colors.textSecondaryLight }]}>{l}</Text>
						</View>
					))}
				</View>
			</View>
			{active !== null && (
				<View pointerEvents="none" style={styles.bubbleWrap}>
					<View style={[styles.bubble, { backgroundColor: colors.businessBg }]}>
						<Text style={[styles.bubbleText, { color: colors.textOnPrimary }]}>{active}</Text>
					</View>
				</View>
			)}
		</>
	);
};

const styles = StyleSheet.create({
	wrap: { position: "absolute", top: 0, bottom: 0, right: 0, justifyContent: "center", paddingVertical: 8 },
	strip: { width: 32, alignItems: "center", justifyContent: "center" },
	letter: { width: 32, alignItems: "center", justifyContent: "center" },
	text: { fontSize: FontSize.sm, fontWeight: FontWeight.bold },
	bubbleWrap: { position: "absolute", top: 0, bottom: 0, left: 0, right: 0, alignItems: "center", justifyContent: "center" },
	bubble: { width: 72, height: 72, borderRadius: BorderRadius.xl, alignItems: "center", justifyContent: "center", opacity: 0.92 },
	bubbleText: { fontSize: 36, fontWeight: FontWeight.bold },
});
