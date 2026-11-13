import { NavigationContainer, createNavigationContainerRef } from '@react-navigation/native';
import { createNativeStackNavigator, type NativeStackScreenProps } from '@react-navigation/native-stack';
import { render } from '@testing-library/react-native';
import React from 'react';
import { Pressable, Text, View } from 'react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';

import type { RootStackParamList } from '@/navigation/types';
import { useInvoiceDraftStore } from '@/state/invoiceDraftStore';

/**
 * Shared harness for the BUG-02 quick-add flow tests: the real screens under
 * test, mounted in a real native-stack navigator (mocked navigation can't
 * catch push/pop *ordering* bugs). Screens outside the flow are stubs that
 * just show their route name and, for the Items step, the draft's customer.
 */
const Stack = createNativeStackNavigator<RootStackParamList>();

export const navigationRef = createNavigationContainerRef<RootStackParamList>();

function StubScreen({ navigation, route }: NativeStackScreenProps<RootStackParamList>) {
  const draftCustomer = useInvoiceDraftStore((state) => state.customer);
  return (
    <View>
      <Text testID="stub-screen-name">{route.name}</Text>
      <Text testID="stub-draft-customer">{draftCustomer?.name ?? ''}</Text>
      <Pressable testID="stub-back" onPress={() => navigation.goBack()}>
        <Text>Back</Text>
      </Pressable>
    </View>
  );
}

/** Route names currently on the stack, bottom to top. */
export function stackRouteNames(): string[] {
  return navigationRef.getRootState()?.routes.map((route) => route.name) ?? [];
}

export async function renderFlow(
  initialRouteName: keyof RootStackParamList,
  screens: Partial<Record<keyof RootStackParamList, React.ComponentType<never>>>,
) {
  const names: (keyof RootStackParamList)[] = [
    'Dashboard',
    'InvoiceList',
    'CustomerList',
    'CreateCustomer',
    'CreateInvoiceItems',
    'CustomerDetail',
  ];
  return render(
    <SafeAreaProvider
      initialMetrics={{ frame: { x: 0, y: 0, width: 390, height: 844 }, insets: { top: 0, left: 0, right: 0, bottom: 0 } }}
    >
      <NavigationContainer ref={navigationRef}>
        <Stack.Navigator initialRouteName={initialRouteName} screenOptions={{ headerShown: false }}>
          {names.map((name) => (
            // eslint-disable-next-line @typescript-eslint/no-explicit-any
            <Stack.Screen key={name} name={name} component={(screens[name] ?? StubScreen) as any} />
          ))}
        </Stack.Navigator>
      </NavigationContainer>
    </SafeAreaProvider>,
  );
}
