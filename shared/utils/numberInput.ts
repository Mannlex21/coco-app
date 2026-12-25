/** Solo dígitos, con un tope de largo. Para enteros (cantidades, minutos, inventario…). */
export const digitsInput = (text: string, maxDigits: number) => text.replace(/\D/g, "").slice(0, maxDigits);

/**
 * Número decimal tal como se teclea: solo dígitos y un punto (la coma del teclado cuenta como punto),
 * con tope de enteros y de decimales. Los de dinero de la base son numeric(10,2): 8 enteros y 2 decimales.
 */
export const decimalInput = (text: string, intDigits = 8, decimals = 2) => {
	const [int, ...rest] = text.replace(/,/g, ".").replace(/[^0-9.]/g, "").split(".");
	const whole = int.slice(0, intDigits);
	return rest.length === 0 ? whole : `${whole}.${rest.join("").slice(0, decimals)}`;
};

/** Monto tecleado a número: «1,500» es mil quinientos y «12,5», doce y medio. NaN si no es un número. */
export const parseAmount = (text: string) => Number(text.trim().replace(/,(?=\d{3}(?!\d))/g, "").replace(",", "."));

/** Largo máximo de un campo de dinero (8 enteros + punto + 2 decimales). */
export const MONEY_INPUT_LENGTH = 11;
