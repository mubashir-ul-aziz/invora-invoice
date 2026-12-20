import { fireEvent, render } from '@testing-library/react-native';
import React from 'react';

jest.mock('expo-image-picker', () => ({
  requestMediaLibraryPermissionsAsync: jest.fn().mockResolvedValue({ granted: true }),
  launchImageLibraryAsync: jest.fn(),
}));

import * as ImagePicker from 'expo-image-picker';

import { svgXmlFromDataUri } from '@/domain/business/signature';

import { SignaturePad } from '../SignaturePad';
import { SignatureStampSection } from '../SignatureStampSection';

const launch = ImagePicker.launchImageLibraryAsync as jest.Mock;

/** One touch event at (x, y) inside the pad, the way React Native's responder delivers it. */
const at = (x: number, y: number) => ({ nativeEvent: { locationX: x, locationY: y } });

async function drawLine(canvas: ReturnType<Awaited<ReturnType<typeof render>>['getByTestId']>) {
  await fireEvent(canvas, 'responderGrant', at(20, 40));
  await fireEvent(canvas, 'responderMove', at(60, 50));
  await fireEvent(canvas, 'responderMove', at(120, 45));
  await fireEvent(canvas, 'responderRelease', at(120, 45));
}

describe('SignaturePad', () => {
  it('turns what was drawn into a cropped SVG signature', async () => {
    const onDone = jest.fn();
    const view = await render(<SignaturePad visible onCancel={jest.fn()} onDone={onDone} />);
    const canvas = view.getByTestId('signature-pad-canvas');
    expect(canvas.props.onStartShouldSetResponder()).toBe(true);
    expect(canvas.props.onResponderTerminationRequest()).toBe(false);

    await drawLine(canvas);
    await fireEvent.press(view.getByTestId('signature-pad-done'));

    expect(onDone).toHaveBeenCalledTimes(1);
    const svg = svgXmlFromDataUri(onDone.mock.calls[0][0]);
    expect(svg).toContain('<path d="M20 40Q60 50 90 47.5L120 45"');
    // Cropped to the ink (x 20–120, y 40–50) plus 5 on every side.
    expect(svg).toContain('viewBox="15 35 110 20"');
  });

  it('does nothing on Done until something is drawn, and Clear starts over', async () => {
    const onDone = jest.fn();
    const view = await render(<SignaturePad visible onCancel={jest.fn()} onDone={onDone} />);

    await fireEvent.press(view.getByTestId('signature-pad-done'));
    expect(onDone).not.toHaveBeenCalled();

    await drawLine(view.getByTestId('signature-pad-canvas'));
    await fireEvent.press(view.getByTestId('signature-pad-clear'));
    await fireEvent.press(view.getByTestId('signature-pad-done'));
    expect(onDone).not.toHaveBeenCalled();
  });

  it('cancels without a signature', async () => {
    const onCancel = jest.fn();
    const onDone = jest.fn();
    const view = await render(<SignaturePad visible onCancel={onCancel} onDone={onDone} />);
    await drawLine(view.getByTestId('signature-pad-canvas'));
    await fireEvent.press(view.getByTestId('signature-pad-cancel'));
    expect(onCancel).toHaveBeenCalledTimes(1);
    expect(onDone).not.toHaveBeenCalled();
  });
});

describe('SignatureStampSection', () => {
  beforeEach(() => launch.mockReset());

  function renderSection(props: Partial<React.ComponentProps<typeof SignatureStampSection>> = {}) {
    const onChangeSignature = jest.fn();
    const onChangeStamp = jest.fn();
    const view = render(
      <SignatureStampSection
        signatureUri={null}
        stampUri={null}
        onChangeSignature={onChangeSignature}
        onChangeStamp={onChangeStamp}
        {...props}
      />,
    );
    return { view, onChangeSignature, onChangeStamp };
  }

  it('shows placeholders and no Remove buttons when nothing is set', async () => {
    const { view } = renderSection();
    const screen = await view;
    expect(screen.getByTestId('signature-placeholder')).toBeTruthy();
    expect(screen.getByTestId('stamp-placeholder')).toBeTruthy();
    expect(screen.queryByTestId('signature-remove')).toBeNull();
    expect(screen.queryByTestId('stamp-remove')).toBeNull();
    expect(screen.getByText('Upload stamp')).toBeTruthy();
  });

  it('draws a signature on the pad and hands it to the form', async () => {
    const { view, onChangeSignature } = renderSection();
    const screen = await view;

    await fireEvent.press(screen.getByTestId('signature-draw'));
    await drawLine(screen.getByTestId('signature-pad-canvas'));
    await fireEvent.press(screen.getByTestId('signature-pad-done'));

    expect(onChangeSignature).toHaveBeenCalledWith(expect.stringMatching(/^data:image\/svg\+xml;charset=utf-8,/));
  });

  it('uploads a stamp photo (square crop) and a signature photo', async () => {
    const { view, onChangeSignature, onChangeStamp } = renderSection();
    const screen = await view;

    launch.mockResolvedValueOnce({ canceled: false, assets: [{ uri: 'file:///cache/stamp.jpg' }] });
    await fireEvent.press(screen.getByTestId('stamp-upload'));
    expect(onChangeStamp).toHaveBeenCalledWith('file:///cache/stamp.jpg');
    expect(launch).toHaveBeenLastCalledWith(expect.objectContaining({ allowsEditing: true, aspect: [1, 1] }));

    launch.mockResolvedValueOnce({ canceled: false, assets: [{ uri: 'file:///cache/sign.jpg' }] });
    await fireEvent.press(screen.getByTestId('signature-upload'));
    expect(onChangeSignature).toHaveBeenCalledWith('file:///cache/sign.jpg');
  });

  it('changes nothing when the picker is cancelled', async () => {
    const { view, onChangeStamp } = renderSection();
    const screen = await view;
    launch.mockResolvedValueOnce({ canceled: true, assets: [] });
    await fireEvent.press(screen.getByTestId('stamp-upload'));
    expect(onChangeStamp).not.toHaveBeenCalled();
  });

  it('previews what is set and removes it', async () => {
    const { view, onChangeSignature, onChangeStamp } = renderSection({
      signatureUri: 'data:image/svg+xml;charset=utf-8,%3Csvg%2F%3E',
      stampUri: 'file:///branding/stamp-1.png',
    });
    const screen = await view;
    expect(screen.getByTestId('signature-preview')).toBeTruthy();
    expect(screen.getByTestId('stamp-preview')).toBeTruthy();
    expect(screen.getByText('Change stamp')).toBeTruthy();

    await fireEvent.press(screen.getByTestId('signature-remove'));
    await fireEvent.press(screen.getByTestId('stamp-remove'));
    expect(onChangeSignature).toHaveBeenCalledWith(null);
    expect(onChangeStamp).toHaveBeenCalledWith(null);
  });
});
