import React, { useEffect, useRef, useState } from 'react';
import { Animated, Easing, Platform, Pressable, type GestureResponderEvent, type PressableProps, type View } from 'react-native';

import { useReduceMotion } from '@/lib/useReduceMotion';
import { PRESS_IN_MS, PRESS_OUT_MS, PRESS_SCALE } from '@/theme/motion';

const AnimatedPressable = Animated.createAnimatedComponent(Pressable);

type Props = PressableProps & { ref?: React.Ref<View> };

/**
 * `Pressable` that shrinks slightly while held down, for buttons and cards that stand on their own. Takes the same
 * props, including a `({ pressed }) => …` style. Keep plain `Pressable` for rows inside a list or menu, text links and
 * inputs, where shrinking would open gaps or look out of place. Doesn't shrink with "reduce motion" on.
 */
export function PressableScale({ style, onPressIn, onPressOut, disabled, ...rest }: Props) {
  const reduceMotion = useReduceMotion();
  const [held, setHeld] = useState(false);
  const scale = useRef(new Animated.Value(1)).current;
  // Disabling a button while it is held (e.g. it starts saving) must let go of it.
  const pressed = held && !disabled;
  // Some cards are only tappable on certain screens; without an action they stay still.
  const shrunk = pressed && !!rest.onPress && !reduceMotion;
  const wasShrunk = useRef(false);

  useEffect(() => {
    if (shrunk === wasShrunk.current) {
      return;
    }
    wasShrunk.current = shrunk;
    Animated.timing(scale, {
      toValue: shrunk ? PRESS_SCALE : 1,
      duration: shrunk ? PRESS_IN_MS : PRESS_OUT_MS,
      easing: Easing.out(Easing.quad),
      useNativeDriver: Platform.OS !== 'web',
    }).start();
  }, [shrunk, scale]);

  return (
    <AnimatedPressable
      {...rest}
      disabled={disabled}
      onPressIn={(event: GestureResponderEvent) => {
        setHeld(true);
        onPressIn?.(event);
      }}
      onPressOut={(event: GestureResponderEvent) => {
        setHeld(false);
        onPressOut?.(event);
      }}
      style={[typeof style === 'function' ? style({ pressed }) : style, { transform: [{ scale }] }]}
    />
  );
}
