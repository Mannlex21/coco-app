export const money = (amount: number) => `${amount < 0 ? "−" : ""}$${Math.abs(amount).toFixed(2)}`;

/** «lunes 18 de enero» a partir de «AAAA-MM-DD». */
export const longDay = (day: string) =>
	new Date(`${day}T00:00:00`).toLocaleDateString("es-MX", { weekday: "long", day: "numeric", month: "long" });

export const shortDay = (day: string) => new Date(`${day}T00:00:00`).toLocaleDateString("es-MX", { day: "numeric", month: "short" });
