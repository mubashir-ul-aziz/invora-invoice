import React, { createContext, useContext, useMemo } from 'react';
import { Animated } from 'react-native';
// RN's own sticky-header wrapper; reused so the stuck date pill keeps all of its Fabric/Android handling.
// Native only: it pulls in RN's renderer internals, which can't be bundled for web (see the .web.tsx twin).
// @ts-expect-error -- untyped internal module (no .d.ts ships for it)
import ScrollViewStickyHeader from 'react-native/Libraries/Components/ScrollView/ScrollViewStickyHeader';

/** How much of the collapsing panel is still on screen (0 = fully hidden). */
export const VisiblePanelHeightContext = createContext<Animated.AnimatedNode | null>(null);

/**
 * Sticky section header that sticks just under the visible part of the
 * collapsing panel instead of at the very top of the list, so a date pill
 * is never hidden behind the search/filter panel. It feeds RN's normal
 * sticky header a scroll offset shifted by the panel's visible height.
 */
export function OffsetStickyHeader(props: any) {
  const visiblePanelHeight = useContext(VisiblePanelHeightContext);
  const { scrollAnimatedValue } = props;
  const shifted = useMemo(
    () => (visiblePanelHeight ? Animated.add(scrollAnimatedValue, visiblePanelHeight) : scrollAnimatedValue),
    [scrollAnimatedValue, visiblePanelHeight],
  );
  return <ScrollViewStickyHeader {...props} scrollAnimatedValue={shifted} />;
}
