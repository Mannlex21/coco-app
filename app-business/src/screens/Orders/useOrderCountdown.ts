import { useEffect, useState } from "react";

/** Milisegundos restantes hasta `expiresAt` (se actualiza cada segundo). null si no hay límite. */
export const useOrderCountdown = (expiresAt?: Date) => {
	const [now, setNow] = useState(() => Date.now());

	useEffect(() => {
		if (!expiresAt) return;
		const id = setInterval(() => setNow(Date.now()), 1000);
		return () => clearInterval(id);
	}, [expiresAt]);

	return expiresAt ? expiresAt.getTime() - now : null;
};
