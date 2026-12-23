import { WheelSelectField } from "@coco/shared/components/WheelSelectField";
import { formatClock } from "@coco/shared/utils/calendar";

const pad = (n: number) => String(n).padStart(2, "0");
const HALF_HOURS = Array.from({ length: 48 }, (_, i) => `${pad(Math.floor(i / 2))}:${i % 2 ? "30" : "00"}`);

interface Props {
	label?: string;
	title: string;
	/** "HH:MM" en 24 h, como se guarda. */
	value: string;
	onChange: (value: string) => void;
	compact?: boolean;
}

/** Elige una hora del día de una lista cada 30 min. */
export const TimeSelect = ({ value, ...props }: Props) => {
	// Un horario guardado fuera de la media hora (p. ej. 09:15) se conserva como opción.
	const values = HALF_HOURS.includes(value) ? HALF_HOURS : [...HALF_HOURS, value].sort();
	return <WheelSelectField {...props} value={value} options={values.map((v) => ({ value: v, label: formatClock(v) }))} />;
};
