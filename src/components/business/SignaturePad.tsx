import { Feather } from '@expo/vector-icons';
import React, { useRef, useState } from 'react';
import { Modal, Platform, Pressable, View, type GestureResponderEvent } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import Svg, { Path } from 'react-native-svg';
import { PressableScale } from '@/components/shared/PressableScale';
import { Text } from '@/components/shared/ScaledText';
import { useReduceMotion } from '@/lib/useReduceMotion';

import {
  buildSignatureSvg,
  SIGNATURE_INK_COLOR,
  SIGNATURE_STROKE_WIDTH,
  strokeToPathData,
  svgToDataUri,
  type SignatureStroke,
} from '@/domain/business/signature';
import { makeStyles, useTheme } from '@/theme/theme';

interface Props {
  visible: boolean;
  onCancel: () => void;
  /** The finished signature as an `image/svg+xml` data uri, cropped to the ink. */
  onDone: (svgDataUri: string) => void;
}

/**
 * A full-screen pad to sign on with a finger, a stylus, or a mouse on web. Each pen-down-to-pen-up line is one
 * stroke; Done turns the strokes into an SVG (`buildSignatureSvg`), so the signature stays sharp on the invoice at
 * any size. Uses React Native's own touch responder (position within the pad is all it needs), so no extra library.
 */
export function SignaturePad({ visible, onCancel, onDone }: Props) {
  const { colors } = useTheme();
  const styles = useStyles();
  const strokes = useRef<SignatureStroke[]>([]);
  const current = useRef<SignatureStroke | null>(null);
  // Bumped on every change, so the drawing re-renders; the strokes themselves live in refs (no copying per move).
  const [, setVersion] = useState(0);
  const redraw = () => setVersion((v) => v + 1);

  const canvasRef = useRef<View>(null);

  const pointOf = (event: GestureResponderEvent) => {
    const { locationX, locationY, pageX, pageY } = event.nativeEvent;
    if (Platform.OS === 'web') {
      // React Native Web measures `location` against the page but the element against the viewport, so it drifts
      // as soon as the page is scrolled. Measure against the pad's own on-screen box instead.
      const rect = (canvasRef.current as unknown as { getBoundingClientRect?: () => DOMRect } | null)?.getBoundingClientRect?.();
      if (rect) {
        return { x: pageX - (globalThis.scrollX ?? 0) - rect.left, y: pageY - (globalThis.scrollY ?? 0) - rect.top };
      }
    }
    return { x: locationX, y: locationY };
  };

  const startStroke = (event: GestureResponderEvent) => {
    current.current = [pointOf(event)];
    strokes.current = [...strokes.current, current.current];
    redraw();
  };

  const extendStroke = (event: GestureResponderEvent) => {
    if (!current.current) return;
    const point = pointOf(event);
    if (!Number.isFinite(point.x) || !Number.isFinite(point.y)) return;
    current.current.push(point);
    redraw();
  };

  const endStroke = () => {
    current.current = null;
  };

  const clear = () => {
    strokes.current = [];
    current.current = null;
    redraw();
  };

  const close = (after: () => void) => {
    after();
    clear();
  };

  const done = () => {
    const svg = buildSignatureSvg(strokes.current);
    if (svg) close(() => onDone(svgToDataUri(svg)));
  };

  const hasInk = strokes.current.length > 0;
  const reduceMotion = useReduceMotion();

  return (
    <Modal visible={visible} animationType={reduceMotion ? 'fade' : 'slide'} onRequestClose={() => close(onCancel)} testID="signature-pad">
      <SafeAreaView style={styles.screen}>
        <View style={styles.header}>
          <Pressable
            onPress={() => close(onCancel)}
            accessibilityRole="button"
            accessibilityLabel="Cancel signing"
            hitSlop={8}
            testID="signature-pad-cancel"
          >
            <Feather name="x" size={22} color={colors.text} />
          </Pressable>
          <Text style={styles.title} accessibilityRole="header">
            Draw your signature
          </Text>
          <View style={styles.headerSpacer} />
        </View>
        <Text style={styles.hint}>
          Sign inside the box with your finger or a stylus. Turn your phone sideways for more room.
        </Text>

        <View
          ref={canvasRef}
          style={[styles.canvas, WEB_NO_SCROLL_OR_SELECT]}
          testID="signature-pad-canvas"
          accessibilityLabel="Signature drawing area"
          onStartShouldSetResponder={() => true}
          onMoveShouldSetResponder={() => true}
          onResponderTerminationRequest={() => false}
          onResponderGrant={startStroke}
          onResponderMove={extendStroke}
          onResponderRelease={endStroke}
          onResponderTerminate={endStroke}
        >
          {/* pointerEvents none: touches must land on the canvas itself, or locationX/Y would be relative to a path. */}
          {/* Explicit 100% size: without it a browser draws the SVG at its default 300×150 and clips the ink. */}
          <Svg style={styles.svg} width="100%" height="100%" pointerEvents="none">
            {strokes.current.map((stroke, index) => (
              <Path
                key={index}
                d={strokeToPathData(stroke)}
                fill="none"
                stroke={SIGNATURE_INK_COLOR}
                strokeWidth={SIGNATURE_STROKE_WIDTH}
                strokeLinecap="round"
                strokeLinejoin="round"
              />
            ))}
          </Svg>
          <View style={styles.baseline} pointerEvents="none">
            <Feather name="x" size={16} color={colors.textFaint} />
            <View style={styles.baselineRule} />
          </View>
        </View>

        <View style={styles.actions}>
          <PressableScale
            onPress={clear}
            disabled={!hasInk}
            accessibilityRole="button"
            accessibilityState={{ disabled: !hasInk }}
            testID="signature-pad-clear"
            style={({ pressed }) => [styles.secondaryButton, (!hasInk || pressed) && styles.dimmed]}
          >
            <Feather name="rotate-ccw" size={16} color={colors.text} />
            <Text style={styles.secondaryLabel}>Clear</Text>
          </PressableScale>
          <PressableScale
            onPress={done}
            disabled={!hasInk}
            accessibilityRole="button"
            accessibilityState={{ disabled: !hasInk }}
            testID="signature-pad-done"
            style={({ pressed }) => [styles.primaryButton, (!hasInk || pressed) && styles.dimmed]}
          >
            <Feather name="check" size={16} color={colors.primaryText} />
            <Text style={styles.primaryLabel}>Use signature</Text>
          </PressableScale>
        </View>
      </SafeAreaView>
    </Modal>
  );
}

/**
 * Web only: dragging on the pad must draw, not select the page's text or scroll the page (which also moved the
 * ink away from the pointer). Native touches never do either.
 */
const WEB_NO_SCROLL_OR_SELECT = (Platform.OS === 'web' ? { userSelect: 'none', touchAction: 'none' } : {}) as object;

const useStyles = makeStyles((colors) => ({
  screen: { flex: 1, backgroundColor: colors.background, padding: 16, gap: 12 },
  header: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  headerSpacer: { width: 22 },
  title: { fontSize: 17, fontWeight: '700', color: colors.text },
  hint: { fontSize: 13, color: colors.textMuted, textAlign: 'center' },
  // Always white, even in dark mode: the ink is dark blue, as on paper.
  canvas: {
    flex: 1,
    maxHeight: 360,
    minHeight: 200,
    backgroundColor: '#FFFFFF',
    borderRadius: 16,
    borderWidth: 1,
    borderColor: colors.borderStrong,
    overflow: 'hidden',
  },
  svg: { position: 'absolute', top: 0, left: 0, right: 0, bottom: 0 },
  baseline: {
    position: 'absolute',
    left: 20,
    right: 20,
    bottom: 48,
    flexDirection: 'row',
    alignItems: 'flex-end',
    gap: 6,
  },
  baselineRule: { flex: 1, height: 1, backgroundColor: '#C7CEDC', marginBottom: 3 },
  actions: { flexDirection: 'row', gap: 12 },
  secondaryButton: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    paddingVertical: 14,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.surface,
  },
  secondaryLabel: { fontSize: 15, fontWeight: '600', color: colors.text },
  primaryButton: {
    flex: 2,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    paddingVertical: 14,
    borderRadius: 12,
    backgroundColor: colors.primary,
  },
  primaryLabel: { fontSize: 15, fontWeight: '700', color: colors.primaryText },
  dimmed: { opacity: 0.5 },
}));
