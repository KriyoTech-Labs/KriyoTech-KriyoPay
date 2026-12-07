import React from 'react';
import { Provider } from 'react-redux';
import { NavigationContainer } from '@react-navigation/native';
import { StatusBar } from 'expo-status-bar';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { GestureHandlerRootView } from 'react-native-gesture-handler';
import { store } from './store';
import { AppNavigator } from './navigation/AppNavigator';
import { Providers } from './providers';

export default function App() {
  return (
    <Provider store={store}>
      <SafeAreaProvider>
        <GestureHandlerRootView style={{ flex: 1 }}>
          <NavigationContainer>
            <Providers>
              <AppNavigator />
            </Providers>
          </NavigationContainer>
          <StatusBar style="light" backgroundColor="#16734A" />
        </GestureHandlerRootView>
      </SafeAreaProvider>
    </Provider>
  );
}
