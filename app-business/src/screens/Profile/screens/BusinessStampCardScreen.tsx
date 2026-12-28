import { StampCardScreen } from "@coco/shared/components/StampCardScreen";
import { useAppStore } from "@coco/shared/hooks/useAppStore";
import { useToast } from "@coco/shared/providers/ToastContext";

/** Tarjeta de sellos del negocio activo (dueño). */
export const BusinessStampCardScreen = ({ navigation }: any) => {
	const business = useAppStore((s) => s.activeBusiness);
	const { showToast } = useToast();
	if (!business) return null;
	return (
		<StampCardScreen
			businessId={business.id}
			businessName={business.name}
			onBack={() => navigation.goBack()}
			onSaved={() => {
				showToast("Tarjeta guardada");
				navigation.goBack();
			}}
		/>
	);
};
