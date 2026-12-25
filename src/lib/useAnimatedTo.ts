import { useEffect, useRef } from 'react';
import { Animated, Easing, Platform } from 'react-native';

import { useReduceMotion } from '@/lib/useReduceMotion';
import { TOGGLE_MS } from '@/theme/motion';

/**
 * An animated value that glides to `target` whenever it changes. It starts there, so nothing moves when a screen first
 * opens, and jumps straight to it when the device's "reduce motion" setting is on.
 */
export function useAnimatedTo(target: number): Animated.Value {
  const reduceMotion = useReduceMotion();
  const value = useRef(new Animated.Value(target)).current;
  const shown = useRef(target);
  useEffect(() => {
    if (shown.current === target) {
      return;
    }
    shown.current = target;
    Animated.timing(value, {
      toValue: target,
      duration: reduceMotion ? 0 : TOGGLE_MS,
      easing: Easing.out(Easing.cubic),
      useNativeDriver: Platform.OS !== 'web',
    }).start();
  }, [target, reduceMotion, value]);
  return value;
}
