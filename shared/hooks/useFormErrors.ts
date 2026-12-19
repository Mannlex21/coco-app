import { useRef, useState } from "react";
import { HostInstance, ScrollViewInstance } from "react-native";
import { useNotice } from "@coco/shared/components/StickyFooter";
import { Spacing } from "@coco/shared/config/theme";

type Errors = Record<string, string | null | undefined | false>;

/**
 * Validación de un formulario (§7.5). `check(errores)` va en cada render, con las llaves en el orden de la
 * pantalla; no se muestra nada hasta que se intenta enviar y cada error se va al corregirlo.
 */
export const useFormErrors = () => {
	const [tried, setTried] = useState(false);
	const notice = useNotice();
	const scrollRef = useRef<ScrollViewInstance>(null);
	const fields = useRef<Record<string, HostInstance | null>>({});

	/** `ref` del contenedor de un campo, para llevar la pantalla hasta él. */
	const field = (key: string) => (node: HostInstance | null) => {
		fields.current[key] = node;
	};

	/** Para formularios que ya guardan sus errores: avisa, sube al primero y devuelve `false` si hay alguno. */
	const report = (errors: Errors) => {
		const bad = Object.entries(errors).filter((e): e is [string, string] => !!e[1]);
		if (!bad.length) return true;
		setTried(true);
		notice.show(
			"error",
			bad.length === 1 ? bad[0][1] : `Revisa ${bad.length} datos: ${bad[0][1]}`,
			bad.map(([, message]) => `• ${message}`).join("\n"),
		);
		const scroll = scrollRef.current;
		const content = scroll?.getInnerViewRef?.();
		if (scroll && content) {
			fields.current[bad[0][0]]?.measureLayout(content, (_x, y) => scroll.scrollTo({ y: Math.max(y - Spacing.md, 0), animated: true }));
		}
		return false;
	};

	const check = (errors: Errors) => ({
		errorOf: (key: string) => (tried ? errors[key] || null : null),
		validate: () => report(errors),
	});

	return { notice, scrollRef, field, check, report };
};
