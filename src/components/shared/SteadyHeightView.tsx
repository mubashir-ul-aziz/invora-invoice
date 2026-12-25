import { NavigationContext, useIsFocused } from '@react-navigation/native';
import React, { useContext, useEffect, useState, type ReactNode } from 'react';
import { View, type StyleProp, type ViewStyle } from 'react-native';

interface Props {
  /** Extra styling; the view sets its own `flex`/`height`. */
  style?: StyleProp<ViewStyle>;
  testID?: string;
  children: ReactNode;
}

/**
 * Fills the space it is given, but keeps its height while another screen covers it. Opening a form hides the bottom
 * tab bar, which makes the screen underneath taller while it is still visible behind the transition; without this,
 * centered cards and floating buttons on that screen visibly slide down.
 */
export function SteadyHeightView(props: Props) {
  // Without a navigator there is no focus to follow (and `useIsFocused` would throw).
  return useContext(NavigationContext) ? <FocusAwareView {...props} /> : <HeightKeepingView {...props} isFocused />;
}

function FocusAwareView(props: Props) {
  return <HeightKeepingView {...props} isFocused={useIsFocused()} />;
}

function HeightKeepingView({ style, testID, children, isFocused }: Props & { isFocused: boolean }) {
  const [height, setHeight] = useState(0);
  // A preloaded tab that was never opened has no settled height to keep.
  const [wasFocused, setWasFocused] = useState(isFocused);
  useEffect(() => {
    if (isFocused) {
      setWasFocused(true);
    }
  }, [isFocused]);

  const keepHeight = !isFocused && wasFocused && height > 0;
  return (
    <View
      style={[style, keepHeight ? { height } : { flex: 1 }]}
      onLayout={(event) => setHeight(event.nativeEvent.layout.height)}
      testID={testID}
    >
      {children}
    </View>
  );
}
