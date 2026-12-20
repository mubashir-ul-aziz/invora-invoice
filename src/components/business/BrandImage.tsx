import * as FileSystem from 'expo-file-system/legacy';
import React, { useEffect, useState } from 'react';
import { Image, View, type StyleProp, type ViewStyle } from 'react-native';
import { SvgXml } from 'react-native-svg';

import { isSvgImageUri, svgXmlFromDataUri } from '@/domain/business/signature';
import { isDataUri } from '@/domain/shared/dataUri';

interface Props {
  uri: string;
  /** The box the image is fitted into (contain), keeping its proportions. Needs a width and a height. */
  style: StyleProp<ViewStyle>;
  testID?: string;
  accessibilityLabel?: string;
}

/**
 * Shows a business image: the logo, a stamp photo, or a signature. A drawn signature is an SVG, which React
 * Native's `Image` can't display, so it goes through `SvgXml` instead, whether it is still a `data:` uri (just
 * drawn) or already saved as an `.svg` file.
 */
export function BrandImage({ uri, style, testID, accessibilityLabel }: Props) {
  const svg = useSvgXml(uri);
  if (!isSvgImageUri(uri)) {
    return (
      <Image
        source={{ uri }}
        style={style as never}
        resizeMode="contain"
        testID={testID}
        accessibilityLabel={accessibilityLabel}
      />
    );
  }
  return (
    <View style={style} testID={testID} accessibilityLabel={accessibilityLabel}>
      {!!svg && <SvgXml xml={svg} width="100%" height="100%" preserveAspectRatio="xMidYMid meet" />}
    </View>
  );
}

/** The SVG markup for an SVG uri (read from its file when needed); null for any other image or while reading. */
function useSvgXml(uri: string): string | null {
  const inline = isDataUri(uri) ? svgXmlFromDataUri(uri) : null;
  const [fromFile, setFromFile] = useState<{ uri: string; xml: string | null } | null>(null);

  useEffect(() => {
    if (isDataUri(uri) || !isSvgImageUri(uri)) return;
    let cancelled = false;
    FileSystem.readAsStringAsync(uri)
      .then((xml) => !cancelled && setFromFile({ uri, xml: xml || null }))
      .catch(() => !cancelled && setFromFile({ uri, xml: null }));
    return () => {
      cancelled = true;
    };
  }, [uri]);

  if (inline) return inline;
  return fromFile?.uri === uri ? fromFile.xml : null;
}
