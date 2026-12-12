import { NavigationContainer, createNavigationContainerRef } from '@react-navigation/native';
import { createNativeStackNavigator, type NativeStackScreenProps } from '@react-navigation/native-stack';
import { render } from '@testing-library/react-native';
import React from 'react';
import { Pressable, View } from 'react-native';
import { Text } from '@/components/shared/ScaledText';
import { SafeAreaProvider } from 'react-native-safe-area-context';

import type { RootStackParamList } from '@/navigation/types';
import { useInvoiceDraftStore } from '@/state/invoiceDraftStore';

/**
 * Test harness for multi-screen flows: the real screens under test, mounted
 * in a real native-stack navigator (mocked navigation can't catch push/pop
 * *ordering* bugs — BUG-02, BUG-11). Every other route is a stub showing its
 * route name plus the invoice draft's customer and line names, with a Back
 * button. Lives outside `__tests__` so Jest doesn't run it as a suite.
 */
const Stack = createNativeStackNavigator<RootStackParamList>();

export const navigationRef = createNavigationContainerRef<RootStackParamList>();

function StubScreen({ navigation, route }: NativeStackScreenProps<RootStackParamList>) {
  const draftCustomer = useInvoiceDraftStore((state) => state.customer);
  const draftItems = useInvoiceDraftStore((state) => state.items);
  return (
    <View>
      <Text testID="stub-screen-name">{route.name}</Text>
      <Text testID="stub-draft-customer">{draftCustomer?.name ?? ''}</Text>
      <Text testID="stub-draft-lines">{draftItems.map((line) => line.itemName).join('|')}</Text>
      <Pressable testID="stub-back" onPress={() => navigation.goBack()}>
        <Text>Back</Text>
      </Pressable>
    </View>
  );
}

/** Routes registered when a test doesn't pass its own list (screens passed in are always registered too). */
const DEFAULT_ROUTE_NAMES: (keyof RootStackParamList)[] = [
  'Dashboard',
  'InvoiceList',
  'CustomerList',
  'CreateCustomer',
  'CreateInvoiceItems',
  'CustomerDetail',
  'ItemList',
  'CreateItem',
  'EditItem',
  'EditInvoiceLine',
];

/** Route names currently on the stack, bottom to top. */
export function stackRouteNames(): string[] {
  return navigationRef.getRootState()?.routes.map((route) => route.name) ?? [];
}

export async function renderFlow(
  initialRouteName: keyof RootStackParamList,
  screens: Partial<Record<keyof RootStackParamList, React.ComponentType<never>>>,
  routeNames: (keyof RootStackParamList)[] = DEFAULT_ROUTE_NAMES,
) {
  const names = Array.from(
    new Set<keyof RootStackParamList>([
      ...routeNames,
      initialRouteName,
      ...(Object.keys(screens) as (keyof RootStackParamList)[]),
    ]),
  );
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
