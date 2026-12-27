/**
 * Para `channel.subscribe(...)`: Realtime no reenvía lo que cambió mientras el canal estuvo caído,
 * así que al volver a unirse se pide de nuevo. La primera unión no recarga (ya hay carga inicial).
 */
export const onRejoin = (reload: () => unknown) => {
	let dropped = false;
	return (status: string) => {
		if (status !== "SUBSCRIBED") dropped = true;
		else if (dropped) {
			dropped = false;
			reload();
		}
	};
};
