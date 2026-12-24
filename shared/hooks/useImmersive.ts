import { create } from "zustand";

/** La pantalla al frente dibuja bajo la barra de estado (el mapa): App quita su margen superior. */
export const useImmersive = create(() => ({ on: false }));
