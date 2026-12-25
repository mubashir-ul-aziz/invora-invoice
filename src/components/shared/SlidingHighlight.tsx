import React, { useState } from 'react';
import { Animated, View, type StyleProp, type ViewStyle } from 'react-native';

import { useAnimatedTo } from '@/lib/useAnimatedTo';

interface Props {
  /** Which option is selected, and how many equally wide options there are. */
  index: number;
  count: number;
  /** The container's own padding, and the gap between its options. */
  inset: number;
  gap: number;
  /** The highlight's fill, corner radius and shadow. */
  style: StyleProp<ViewStyle>;
}

/** The filled pill behind the selected option of a segmented control, sliding when the selection changes. Render it as the container's first child. */
export function SlidingHighlight({ index, count, inset, gap, style }: Props) {
  const [width, setWidth] = useState(0);
  const position = useAnimatedTo(index);
  const optionWidth = (width - gap * (count - 1)) / count;
  return (
    <View
      pointerEvents="none"
      style={{ position: 'absolute', top: inset, bottom: inset, left: inset, right: inset }}
      onLayout={(event) => setWidth(event.nativeEvent.layout.width)}
    >
      <Animated.View
        style={[
          style,
          { position: 'absolute', top: 0, bottom: 0 },
          width > 0
            ? { left: 0, width: optionWidth, transform: [{ translateX: Animated.multiply(position, optionWidth + gap) }] }
            : // The first frame, before the control is measured.
              { left: `${(index / count) * 100}%`, width: `${100 / count}%` },
        ]}
      />
    </View>
  );
}
