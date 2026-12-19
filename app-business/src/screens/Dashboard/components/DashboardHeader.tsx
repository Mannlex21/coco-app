import React from "react";
import { NotificationBell, TabHeader } from "@coco/shared/components";
import { useAppStore } from "@coco/shared/hooks/useAppStore";
import { useBusiness, useUser } from "@coco/shared/hooks/supabase";

interface Props {
	/** Línea pequeña sobre el nombre del negocio. Sin ella se saluda al usuario (Inicio). */
	label?: string;
	/** Acción extra a la izquierda de la campana (p. ej. la vista previa en Catálogo). */
	extraAction?: React.ReactNode;
	onBack?: () => void;
}

/** Encabezado de las pestañas del negocio: pantalla (o saludo) arriba, nombre del negocio debajo y la campana. */
export const DashboardHeader = ({ label, extraAction, onBack }: Props) => {
	const { user } = useAppStore();
	const { loadingUser } = useUser();
	const { activeBusiness, loadings } = useBusiness();
	const firstName = user?.name ? user.name.split(" ")[0] : "Socio";

	return (
		<TabHeader
			onBack={onBack}
			label={label ?? `¡Hola, ${firstName}!`}
			loadingLabel={!label && loadingUser}
			title={activeBusiness ? activeBusiness.name : "Configurar mi negocio"}
			loadingTitle={loadings.fetch}
			right={
				<>
					{extraAction}
					<NotificationBell />
				</>
			}
		/>
	);
};
