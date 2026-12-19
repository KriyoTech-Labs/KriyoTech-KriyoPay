import React from "react";
import { ScrollView, Text } from "react-native";
import type { NativeStackScreenProps } from "@react-navigation/native-stack";
import { createNativeStackNavigator } from "@react-navigation/native-stack";
import { createBottomTabNavigator } from "@react-navigation/bottom-tabs";
import { Ionicons } from "@expo/vector-icons";
import { useAuth } from "../hooks/useAuth";
import { useTrips } from "../hooks/useTrips";
import { DashboardScreen } from "../screens/DashboardScreen";
import { TripsScreen } from "../screens/TripsScreen";
import { LoginScreen } from "../screens/LoginScreen";
import { CopilotScreen } from "../screens/CopilotScreen";

export type AppStackParams = {
  Login: undefined;
  MainTabs: undefined;
  TripDetail: { tripId: string };
};

const Stack = createNativeStackNavigator<AppStackParams>();
const Tab = createBottomTabNavigator();
const tabIcons: Record<string, React.ComponentProps<typeof Ionicons>["name"]> =
  {
    Dashboard: "home-outline",
    Trips: "car-outline",
    Copilot: "sparkles-outline",
  };

function MainTabs() {
  const { user, logout } = useAuth();
  return (
    <Tab.Navigator
      screenOptions={({ route }) => ({
        tabBarActiveTintColor: "#16734A",
        tabBarIcon: ({ color, size }) => (
          <Ionicons name={tabIcons[route.name]} color={color} size={size} />
        ),
        headerRight: () => (
          <Text
            accessibilityRole="button"
            onPress={logout}
            style={{ paddingHorizontal: 16 }}
          >
            Sign out
          </Text>
        ),
      })}
    >
      {user?.role !== "DRIVER" && (
        <Tab.Screen name="Dashboard" component={DashboardScreen} />
      )}
      <Tab.Screen name="Trips" component={TripsScreen} />
      {user?.role !== "DRIVER" && (
        <Tab.Screen name="Copilot" component={CopilotScreen} />
      )}
    </Tab.Navigator>
  );
}

function TripDetail({
  route,
}: NativeStackScreenProps<AppStackParams, "TripDetail">) {
  const { trips } = useTrips();
  const trip = trips.find((item) => item.id === route.params.tripId);

  return (
    <ScrollView contentContainerStyle={{ padding: 20, gap: 12 }}>
      {trip ? (
        <>
          <Text
            accessibilityRole="header"
            style={{ fontSize: 20, fontWeight: "600" }}
          >
            {trip.tripNumber}
          </Text>
          <Text>
            {trip.origin} → {trip.destination}
          </Text>
          <Text>{trip.status.replace(/_/g, " ")}</Text>
          {trip.vehicleReg && <Text>{trip.vehicleReg}</Text>}
          {trip.driverName && <Text>{trip.driverName}</Text>}
          {trip.stops.map((stop) => (
            <Text key={stop.id}>
              {stop.sequence}. {stop.address} · {stop.status}
            </Text>
          ))}
        </>
      ) : (
        <Text>This trip is no longer in the current list.</Text>
      )}
    </ScrollView>
  );
}

export function AppNavigator() {
  const { isAuthenticated } = useAuth();
  return (
    <Stack.Navigator>
      {isAuthenticated ? (
        <>
          <Stack.Screen
            name="MainTabs"
            component={MainTabs}
            options={{ headerShown: false }}
          />
          <Stack.Screen
            name="TripDetail"
            component={TripDetail}
            options={{ title: "Trip details" }}
          />
        </>
      ) : (
        <Stack.Screen
          name="Login"
          component={LoginScreen}
          options={{ headerShown: false }}
        />
      )}
    </Stack.Navigator>
  );
}
