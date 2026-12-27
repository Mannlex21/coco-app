import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { Modal, type ModalProps } from "react-native";
import { HideBack } from "@coco/shared/components/ScreenHeader";
import { closingElsewhere, finishDismissing, forget, notify, startDismissing, track, waitForClosing, type Presence } from "@coco/shared/components/modalGate";

/** `Modal` nativo que en iOS espera a que otro modal termine de cerrarse antes de abrirse (ver modalGate). */
export const GatedModal = ({ visible, onDismiss, blocking, children, ...props }: ModalProps & { blocking?: boolean }) => {
	const me = useRef(Symbol("GatedModal")).current;
	const presence = useRef<Presence>({ visible: !!visible, mounted: false, dismissing: false }).current;
	const [shown, setShown] = useState(false);

	// Antes de cualquier efecto: los demás modales ven si éste se está cerrando.
	useLayoutEffect(() => {
		presence.visible = !!visible;
		presence.mounted = shown;
		presence.blocking = blocking;
		track(me, presence);
	});
	useEffect(() => () => forget(me), [me]);

	useEffect(() => {
		if (visible) {
			if (!closingElsewhere(me)) return setShown(true);
			return waitForClosing(() => {
				if (!closingElsewhere(me)) setShown(true);
			});
		}
		if (!shown) return;
		setShown(false);
		startDismissing(presence, () => {
			finishDismissing(presence);
			notify();
		});
		// Solo cambia lo pedido por la pantalla.
		// eslint-disable-next-line react-hooks/exhaustive-deps
	}, [visible]);

	return (
		<Modal
			{...props}
			visible={shown}
			onDismiss={() => {
				finishDismissing(presence);
				onDismiss?.();
			}}
		>
			{/* Un modal no tiene el menú al lado: su flecha es la única salida. */}
			<HideBack.Provider value={false}>{children}</HideBack.Provider>
		</Modal>
	);
};
