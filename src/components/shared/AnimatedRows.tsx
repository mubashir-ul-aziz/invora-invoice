import React, { useEffect, useRef, useState } from 'react';
import { Animated, Easing, View } from 'react-native';

import { useReduceMotion } from '@/lib/useReduceMotion';
import { ROW_MS } from '@/theme/motion';

interface Props {
  /** The rows, each with a stable `key` that belongs to the item, not to its position. */
  children: React.ReactNode;
  /** The parent's `gap`, which a collapsing row closes along with its height. */
  gap: number;
  /** Wait before a new row grows in, e.g. while the form that added it is still sliding away. */
  enterDelay?: number;
}

interface Row {
  key: string;
  element: React.ReactElement;
  entering: boolean;
  exiting: boolean;
}

/** The rows to draw now: the current ones, plus removed ones kept after the row they used to follow. */
function mergeRows(previous: Row[] | null, elements: React.ReactElement[]): Row[] {
  const rows: Row[] = elements.map((element) => {
    const key = String(element.key);
    const existing = previous?.find((row) => row.key === key);
    // Rows that are there from the start don't animate in.
    return { key, element, entering: existing ? existing.entering : previous !== null, exiting: false };
  });
  previous?.forEach((row, index) => {
    if (rows.some((other) => other.key === row.key)) {
      return;
    }
    const before = index === 0 ? -1 : rows.findIndex((other) => other.key === previous[index - 1].key);
    rows.splice(before + 1, 0, { ...row, exiting: true });
  });
  return rows;
}

/**
 * Animates rows being added and removed in a short, non-virtualized list: a new row grows and fades in, a removed one
 * fades and collapses, and everything below moves smoothly because the layout itself changes. Renders no container of
 * its own, so it goes straight inside the parent that sets the `gap`. With "reduce motion" on, changes are instant.
 */
export function AnimatedRows({ children, gap, enterDelay = 0 }: Props) {
  const reduceMotion = useReduceMotion();
  const drawn = useRef<Row[] | null>(null);
  const [, redraw] = useState(0);

  const elements = React.Children.toArray(children).filter(React.isValidElement);
  const rows = mergeRows(drawn.current, elements).filter((row) => !(reduceMotion && row.exiting));
  drawn.current = rows;

  const remove = (key: string) => {
    drawn.current = (drawn.current ?? []).filter((row) => !(row.key === key && row.exiting));
    redraw((count) => count + 1);
  };

  return (
    <>
      {rows.map((row) => (
        <AnimatedRow
          key={row.key}
          animateIn={row.entering && !reduceMotion}
          exiting={row.exiting}
          gap={gap}
          enterDelay={enterDelay}
          onGone={() => remove(row.key)}
        >
          {row.element}
        </AnimatedRow>
      ))}
    </>
  );
}

interface AnimatedRowProps {
  animateIn: boolean;
  exiting: boolean;
  gap: number;
  enterDelay: number;
  onGone: () => void;
  children: React.ReactNode;
}

function AnimatedRow({ animateIn, exiting, gap, enterDelay, onGone, children }: AnimatedRowProps) {
  const progress = useRef(new Animated.Value(animateIn ? 0 : 1)).current;
  const [moving, setMoving] = useState(animateIn);
  const [height, setHeight] = useState(0);
  const settled = useRef(!animateIn);
  const latestOnGone = useRef(onGone);
  latestOnGone.current = onGone;

  useEffect(() => {
    if (!exiting && settled.current) {
      return undefined;
    }
    const entering = !exiting;
    settled.current = false;
    setMoving(true);
    // Height can't run on the native driver.
    const animation = Animated.timing(progress, {
      toValue: entering ? 1 : 0,
      duration: ROW_MS,
      delay: entering ? enterDelay : 0,
      easing: Easing.inOut(Easing.cubic),
      useNativeDriver: false,
    });
    animation.start(({ finished }) => {
      if (!finished) {
        return;
      }
      if (entering) {
        settled.current = true;
        setMoving(false);
      } else {
        latestOnGone.current();
      }
    });
    return () => animation.stop();
    // Only a row starting to leave, or coming back, restarts the animation.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [exiting]);

  const animating = moving || exiting;
  return (
    <Animated.View
      pointerEvents={exiting ? 'none' : 'auto'}
      accessibilityElementsHidden={exiting}
      importantForAccessibility={exiting ? 'no-hide-descendants' : 'auto'}
      style={
        // At rest the row has no height or clipping of its own, so it can still grow and keep its shadow.
        animating && {
          overflow: 'hidden',
          opacity: progress,
          height: Animated.multiply(progress, height),
          marginBottom: progress.interpolate({ inputRange: [0, 1], outputRange: [-gap, 0] }),
        }
      }
    >
      <View style={{ flexShrink: 0 }} onLayout={(event) => setHeight(event.nativeEvent.layout.height)}>
        {children}
      </View>
    </Animated.View>
  );
}
