import { createContext } from 'react';
import type { Animated } from 'react-native';

/** How much of the collapsing panel is still on screen (0 = fully hidden). */
export const VisiblePanelHeightContext = createContext<Animated.AnimatedNode | null>(null);

/**
 * Web: RN's internal ScrollViewStickyHeader can't be bundled for web, and
 * react-native-web renders sticky section headers with CSS `position: sticky`
 * instead, ignoring StickyHeaderComponent. Leave it unset there.
 */
export const OffsetStickyHeader = undefined;
