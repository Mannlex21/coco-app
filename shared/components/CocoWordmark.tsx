import React, { useEffect, useRef } from "react";
import { StyleSheet, View } from "react-native";
import Svg, { Path } from "react-native-svg";
import { create } from "zustand";
import { Text } from "@coco/shared/components/Typography";
import { FontSize, FontWeight, Spacing } from "../config/theme";
import { useTheme } from "../hooks/useTheme";
import { useRoleGlyph } from "../hooks/useRoleGlyph";
import glyphs from "../config/cocoGlyphs.json";

interface Props {
	/** Ancho en px; el alto sigue la proporción 300:120. */
	width?: number;
	/** Color de la última "o" (anillo con brote). Por defecto, el del rol. */
	color: string;
	/** Nombre del rol bajo el logo. Solo el acceso lo pasa: es el sitio donde aterriza el splash de arranque. */
	label?: string;
}

/** Mientras el splash cubre la pantalla, el logo del acceso no se dibuja: lo pinta el splash al llegar. */
export const useSplashCover = create(() => ({ covered: false }));

/** Logo del acceso en pantalla; el splash lo mide para saber a dónde moverse. */
export const wordmarkSlot: { mark: React.ComponentRef<typeof View> | null; label: React.ComponentRef<typeof View> | null } = { mark: null, label: null };

/** Logotipo estático "coco": c-o-c en tinta y la última "o" como anillo con brote y el símbolo de la app. */
export const CocoWordmark: React.FC<Props> = ({ width = 180, color, label }) => {
	const { colors } = useTheme();
	const covered = useSplashCover((s) => s.covered);
	const glyph = useRoleGlyph();
	const mark = useRef<React.ComponentRef<typeof View>>(null);
	const tag = useRef<React.ComponentRef<typeof View>>(null);
	const ink = colors.textPrimaryLight;
	const stroke = { strokeWidth: 13, strokeLinecap: "round" as const, fill: "none" };

	useEffect(() => {
		if (!label) return;
		const node = mark.current;
		wordmarkSlot.mark = node;
		wordmarkSlot.label = tag.current;
		return () => {
			if (wordmarkSlot.mark === node) wordmarkSlot.mark = wordmarkSlot.label = null;
		};
	}, [label]);

	const art = (
		<Svg width={width} height={(width * 120) / 300} viewBox="0 0 300 120">
			<Path d="M 82.05 49 A 22 22 0 1 0 82.05 71" stroke={ink} {...stroke} />
			<Path d="M 121 38 A 22 22 0 1 1 121 82 A 22 22 0 1 1 121 38" stroke={ink} {...stroke} />
			<Path d="M 198.05 49 A 22 22 0 1 0 198.05 71" stroke={ink} {...stroke} />
			<Path d="M 237 38 A 22 22 0 1 1 237 82 A 22 22 0 1 1 237 38" stroke={color} {...stroke} />
			<Path d={glyphs[glyph]} fill={color} fillRule="evenodd" transform="translate(228.5 51.5) scale(0.17)" />
			<Path
				d="M0 0 C -7.2 -6 -6.7 -17.3 0 -24 C 6.7 -17.3 7.2 -6 0 0 Z"
				fill={colors.leaf}
				transform="translate(249.7 36.1) rotate(28)"
			/>
			<Path
				d="M0 -3 L0 -19"
				stroke={colors.leafRib}
				strokeWidth={1.3}
				strokeLinecap="round"
				transform="translate(249.7 36.1) rotate(28)"
			/>
		</Svg>
	);
	if (!label) return art;

	return (
		<View style={[styles.block, covered && styles.hidden]}>
			<View ref={mark} collapsable={false}>
				{art}
			</View>
			<View ref={tag} collapsable={false} style={styles.labelBox}>
				<Text style={[wordmarkLabelStyle, { color: colors.textSecondaryLight }]}>{label}</Text>
			</View>
		</View>
	);
};

const styles = StyleSheet.create({
	block: { alignItems: "center", marginBottom: Spacing.xl },
	hidden: { opacity: 0 },
	labelBox: { marginTop: Spacing.xs },
	label: {
		fontSize: FontSize.sm,
		fontWeight: FontWeight.bold,
		letterSpacing: 1.8,
		textTransform: "uppercase",
	},
});

export const wordmarkLabelStyle = styles.label;
