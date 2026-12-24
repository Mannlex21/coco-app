/**
 * `delete_my_account` deja la fila `users` (por el historial) marcada como suspendida y sin correo. No es una
 * suspensión: a esa cuenta no se le muestra «Acceso suspendido», solo queda fuera.
 */
export const isDeletedAccount = (row: { status: string | null; email: string | null }) =>
	row.status === "suspended" && !row.email;
