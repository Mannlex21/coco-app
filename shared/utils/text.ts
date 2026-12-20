/** Para comparar lo que se escribe: sin acentos, mayúsculas ni espacios de más. */
export const plain = (s: string) =>
	s.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/\s+/g, " ").trim();
