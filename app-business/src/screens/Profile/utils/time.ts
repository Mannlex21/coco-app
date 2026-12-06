// Zonas de México que acepta la base (businesses_timezone_check).
export const TIMEZONE_OPTIONS = [
	{
		label: "Centro (CDMX, Jalisco, Yucatán...)",
		value: "America/Mexico_City",
	},
	{ label: "Pacífico (Nayarit, Sinaloa, BCS...)", value: "America/Mazatlan" },
	{ label: "Sonora", value: "America/Hermosillo" },
	{ label: "Noroeste (Baja California)", value: "America/Tijuana" },
	{ label: "Sureste (Quintana Roo)", value: "America/Cancun" },
];

export const isValidTime = (value: string) =>
	/^([01]\d|2[0-3]):[0-5]\d$/.test(value);

// Escribe "0900" y lo muestra como "09:00".
export const formatTimeInput = (raw: string) => {
	const digits = raw.replace(/\D/g, "").slice(0, 4);
	return digits.length > 2
		? `${digits.slice(0, 2)}:${digits.slice(2)}`
		: digits;
};
