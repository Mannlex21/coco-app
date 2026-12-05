import React from "react";
import { createStackNavigator } from "@react-navigation/stack";
import { HomeScreen } from "@/screens/Home/HomeScreen";

const RootStack = createStackNavigator();

export const MainNavigator = () => (
	<RootStack.Navigator screenOptions={{ headerShown: false }}>
		<RootStack.Screen name="Inicio" component={HomeScreen} />
	</RootStack.Navigator>
);
