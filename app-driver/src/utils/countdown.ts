/** "1:30" para los milisegundos que faltan (nunca negativo). */
export const formatCountdown = (remainingMs: number) => {
	const totalSeconds = Math.max(0, Math.ceil(remainingMs / 1000));
	const minutes = Math.floor(totalSeconds / 60);
	const seconds = totalSeconds % 60;
	return `${minutes}:${seconds.toString().padStart(2, "0")}`;
};
