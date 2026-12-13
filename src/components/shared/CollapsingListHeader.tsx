import { useEffect, useMemo, useRef, useState } from 'react';
import { Animated, type LayoutChangeEvent } from 'react-native';
import { OffsetStickyHeader, VisiblePanelHeightContext } from './OffsetStickyHeader';

export const StickyUnderPanel = VisiblePanelHeightContext.Provider;

/**
 * "Quick return" panel above a list: the panel slides up out of view while
 * the list scrolls down, and slides back as soon as the list scrolls up,
 * staying pinned to the top of the screen. All of it runs on the native
 * driver, so it tracks the finger without JS round-trips.
 *
 * Usage: render the panel in an absolutely positioned `Animated.View` with
 * `panelProps`, give the list `listProps` (an `Animated.SectionList`), pad
 * the list's content by `panelHeight`, and wrap the list in
 * `<StickyUnderPanel value={visiblePanelHeight}>` so its sticky date
 * headers stop under the panel.
 */
export function useCollapsingListHeader(listMounted: boolean) {
  const scrollY = useRef(new Animated.Value(0)).current;
  const [panelHeight, setPanelHeight] = useState(0);

  const { translateY, visiblePanelHeight } = useMemo(() => {
    const range = Math.max(panelHeight, 1);
    // Ignore iOS pull-down bounce (negative offsets) so it doesn't count as "scrolling up".
    const offset = scrollY.interpolate({
      inputRange: [0, 1],
      outputRange: [0, 1],
      extrapolateLeft: 'clamp',
    });
    const hidden = Animated.diffClamp(offset, 0, range);
    const translate = Animated.multiply(hidden, -1);
    return {
      translateY: translate,
      visiblePanelHeight: Animated.add(translate, panelHeight),
    };
  }, [scrollY, panelHeight]);

  // A freshly mounted list starts at the top, so the panel must be fully shown again.
  useEffect(() => {
    if (listMounted) {
      scrollY.setValue(0);
    }
  }, [listMounted, scrollY]);

  const onScroll = useMemo(
    () =>
      Animated.event([{ nativeEvent: { contentOffset: { y: scrollY } } }], {
        useNativeDriver: true,
      }),
    [scrollY],
  );

  const onPanelLayout = (event: LayoutChangeEvent) => {
    const height = Math.round(event.nativeEvent.layout.height);
    setPanelHeight((current) => (current === height ? current : height));
  };

  return {
    panelHeight,
    panelProps: {
      onLayout: onPanelLayout,
      style: { transform: [{ translateY }] },
    },
    listProps: {
      onScroll,
      scrollEventThrottle: 16,
      stickySectionHeadersEnabled: true,
      StickyHeaderComponent: OffsetStickyHeader,
    },
    visiblePanelHeight,
  };
}
