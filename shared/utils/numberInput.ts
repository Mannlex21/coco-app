/** Solo dígitos, con un tope de largo. Para enteros (cantidades, minutos, inventario…). */
export const digitsInput = (text: string, maxDigits: number) => text.replace(/\D/g, "").slice(0, maxDigits);

/**
 * Número decimal tal como se teclea: solo dígitos y un punto (la coma del teclado cuenta como punto),
 * con tope de enteros y de decimales. Para porcentajes y cantidades; el dinero usa moneyInput.
 */
export const decimalInput = (text: string, intDigits = 8, decimals = 2) => {
	const [int, ...rest] = text.replace(/,/g, ".").replace(/[^0-9.]/g, "").split(".");
	const whole = int.slice(0, intDigits);
	return rest.length === 0 ? whole : `${whole}.${rest.join("").slice(0, decimals)}`;
};

/**
 * Dinero tal como se teclea: la coma se conserva, porque «1,500» son mil quinientos y «12,5», doce y medio
 * (lo decide parseAmount al leerlo). 8 enteros y 2 decimales, como numeric(10,2).
 */
export const moneyInput = (text: string) => {
	const [int, ...rest] = text
		.replace(/[^\d.,]/g, "")
		.replace(/(,\d{3})\d+/g, "$1") // tras una coma de miles no cabe un cuarto dígito
		.split(".");
	let digits = 0;
	const whole = int.replace(/\d/g, (d) => (++digits <= 8 ? d : ""));
	return rest.length === 0 ? whole : `${whole}.${rest.join("").replace(/,/g, "").slice(0, 2)}`;
};

/** Monto tecleado a número: «1,500» es mil quinientos y «12,5», doce y medio. NaN si no es un número. */
export const parseAmount = (text: string) => Number(text.trim().replace(/,(?=\d{3}(?!\d))/g, "").replace(",", "."));

/** Largo máximo de un campo de dinero (8 enteros + punto + 2 decimales). */
export const MONEY_INPUT_LENGTH = 11;
