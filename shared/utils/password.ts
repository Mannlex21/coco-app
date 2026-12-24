export const PASSWORD_HINT = "8 o más, con mayúscula, minúscula y número";

/** Qué le falta a una contraseña nueva, o null. Misma regla que Auth (`lower_upper_letters_digits`, mínimo 8). */
export const passwordProblem = (password: string) =>
	password.length >= 8 && /[a-z]/.test(password) && /[A-Z]/.test(password) && /\d/.test(password) ? null : PASSWORD_HINT;

/** 0 vacía, 1 débil, 2 media (cumple lo mínimo), 3 fuerte (además es larga o lleva un símbolo). */
export const passwordStrength = (password: string) =>
	!password ? 0 : passwordProblem(password) ? 1 : password.length >= 12 || /[^A-Za-z0-9]/.test(password) ? 3 : 2;
