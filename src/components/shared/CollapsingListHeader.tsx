import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { Animated, type LayoutChangeEvent, type View } from 'react-native';
import { OffsetStickyHeader, VisiblePanelHeightContext } from './OffsetStickyHeader';

export const StickyUnderPanel = VisiblePanelHeightContext.Provider;

/**
 * Panel above a list that scrolls away with the list's content and returns
 * only when the list is back at its top, so while scrolled just the date pill
 * stays stuck under the page header. All of it runs on the native driver, so
 * it tracks the finger without JS round-trips.
 *
 * Usage: render the panel in an absolutely positioned `Animated.View` with
 * `panelProps` (inside a parent with `overflow: 'hidden'`, or the panel slides
 * over the page header), give the list `listProps` (an `Animated.SectionList`), pad
 * the list's content by `panelHeight`, and wrap the list in
 * `<StickyUnderPanel value={visiblePanelHeight}>` so its sticky date
 * headers stop under the panel.
 */
export function useCollapsingListHeader(listMounted: boolean) {
  const scrollY = useRef(new Animated.Value(0)).current;
  const [panelHeight, setPanelHeight] = useState(0);

  // Measured before the first frame is shown; waiting for `onLayout` would draw the list under the panel, then jump.
  const panelRef = useRef<View>(null);
  useLayoutEffect(() => {
    if (panelHeight === 0) {
      panelRef.current?.measure?.((_x, _y, _width, height) => {
        if (height > 0) {
          setPanelHeight(Math.round(height));
        }
      });
    }
  });

  const { translateY, visiblePanelHeight } = useMemo(() => {
    const range = Math.max(panelHeight, 1);
    // Clamped both ways: iOS pull-down bounce doesn't move the panel, and it stops once fully hidden.
    const translate = scrollY.interpolate({
      inputRange: [0, range],
      outputRange: [0, -range],
      extrapolate: 'clamp',
    });
    return {
      translateY: translate,
      visiblePanelHeight: Animated.add(translate, panelHeight),
    };
  }, [scrollY, panelHeight]);

  // A freshly mounted list starts at the top, and with no list nothing can scroll the panel back: show it fully either way.
  useEffect(() => {
    scrollY.setValue(0);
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
      ref: panelRef,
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
