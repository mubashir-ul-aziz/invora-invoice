import { createNavigationContainerRef, NavigationContainer } from '@react-navigation/native';
import { createNativeStackNavigator } from '@react-navigation/native-stack';
import { act, fireEvent, render } from '@testing-library/react-native';
import React from 'react';
import { StyleSheet, Text, View } from 'react-native';

import { SteadyHeightView } from '@/components/shared/SteadyHeightView';

type Params = { List: undefined; Form: undefined };
const Stack = createNativeStackNavigator<Params>();

function List() {
  return (
    <SteadyHeightView testID="area">
      <Text>Content</Text>
    </SteadyHeightView>
  );
}

function Form() {
  return <View testID="form" />;
}

describe('SteadyHeightView', () => {
  it('keeps its height while another screen covers it, then fills the space again', async () => {
    const ref = createNavigationContainerRef<Params>();
    const view = await render(
      <NavigationContainer ref={ref}>
        <Stack.Navigator>
          <Stack.Screen name="List" component={List} />
          <Stack.Screen name="Form" component={Form} />
        </Stack.Navigator>
      </NavigationContainer>,
    );
    const areaStyle = () => StyleSheet.flatten(view.getByTestId('area', { includeHiddenElements: true }).props.style);

    await fireEvent(view.getByTestId('area'), 'layout', { nativeEvent: { layout: { x: 0, y: 0, width: 360, height: 600 } } });
    expect(areaStyle().flex).toBe(1);

    await act(async () => ref.navigate('Form'));
    expect(areaStyle().height).toBe(600);
    expect(areaStyle().flex).toBeUndefined();

    await act(async () => ref.goBack());
    expect(areaStyle().flex).toBe(1);
    expect(areaStyle().height).toBeUndefined();
  });

  it('renders outside a navigator', async () => {
    const view = await render(<List />);
    expect(view.getByText('Content')).toBeTruthy();
  });
});
