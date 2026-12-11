import { useEffect, useState } from "react";

/** Milisegundos que faltan para `expiresAt` (se actualiza cada segundo), o null si no hay límite. */
export const useCountdown = (expiresAt?: Date) => {
	const end = expiresAt?.getTime();
	const [now, setNow] = useState(Date.now());

	useEffect(() => {
		if (!end) return;
		setNow(Date.now());
		const id = setInterval(() => setNow(Date.now()), 1000);
		return () => clearInterval(id);
	}, [end]);

	return end ? end - now : null;
};
