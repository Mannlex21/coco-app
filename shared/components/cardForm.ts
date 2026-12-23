/** El formulario de tarjeta, con campos seguros de Mercado Pago. */
export interface CardForm {
	title: string;
	publicKey: string;
	/** Lo que se va a cobrar. Sin monto solo se captura la tarjeta para guardarla. */
	amount?: number;
	/** Correo del pagador al cobrar una tarjeta que no está guardada. */
	email?: string;
	/** Tarjeta guardada: sus datos se muestran fijos y solo se pide el código de seguridad. */
	savedCard?: { id: string; method: string; number: string; expiry: string; holder: string | null };
}
