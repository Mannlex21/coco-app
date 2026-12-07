import React from "react";
import Svg, { Path } from "react-native-svg";
import { useTheme } from "../hooks/useTheme";

interface Props {
	/** Ancho en px; el alto sigue la proporción 300:120. */
	width?: number;
	/** Color de la última "o" (anillo con brote). Por defecto, el del rol. */
	color: string;
}

/** Logotipo estático "coco": c-o-c en tinta y la última "o" como anillo con brote. */
export const CocoWordmark: React.FC<Props> = ({ width = 180, color }) => {
	const { colors } = useTheme();
	const ink = colors.textPrimaryLight;
	const stroke = { strokeWidth: 13, strokeLinecap: "round" as const, fill: "none" };
	return (
		<Svg width={width} height={(width * 120) / 300} viewBox="0 0 300 120">
			<Path d="M 82.05 49 A 22 22 0 1 0 82.05 71" stroke={ink} {...stroke} />
			<Path d="M 121 38 A 22 22 0 1 1 121 82 A 22 22 0 1 1 121 38" stroke={ink} {...stroke} />
			<Path d="M 198.05 49 A 22 22 0 1 0 198.05 71" stroke={ink} {...stroke} />
			<Path d="M 237 38 A 22 22 0 1 1 237 82 A 22 22 0 1 1 237 38" stroke={color} {...stroke} />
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
};
