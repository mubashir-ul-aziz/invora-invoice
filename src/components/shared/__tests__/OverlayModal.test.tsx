import { act, fireEvent, render, screen } from '@testing-library/react-native';
import React from 'react';
import { Platform, Text } from 'react-native';

import { OverlayModal } from '../OverlayModal';

const onClose = jest.fn();

function Pair({ first, second = false, text = 'First' }: { first: boolean; second?: boolean; text?: string }) {
  return (
    <>
      {/* Before the other one in the tree, so its effects run first. */}
      <OverlayModal visible={second} onClose={jest.fn()} variant="dialog">
        <Text>Second</Text>
      </OverlayModal>
      <OverlayModal visible={first} onClose={onClose} variant="sheet" testID="first" backdropTestID="first-backdrop">
        <Text>{text}</Text>
      </OverlayModal>
    </>
  );
}

const advance = (ms: number) => act(async () => jest.advanceTimersByTime(ms));

describe('OverlayModal', () => {
  const realOS = Platform.OS;
  beforeEach(() => {
    jest.useFakeTimers();
    // Jest finishes native-driver animations instantly; web uses the JS driver, so closing takes real time here.
    Platform.OS = 'web' as typeof Platform.OS;
    onClose.mockClear();
  });
  afterEach(() => {
    Platform.OS = realOS;
    jest.useRealTimers();
  });

  it('renders nothing while closed and closes from the backdrop', async () => {
    const view = await render(<Pair first={false} />);
    expect(screen.queryByText('First')).toBeNull();

    await view.rerender(<Pair first />);
    await advance(400);
    await fireEvent.press(screen.getByTestId('first-backdrop'));
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it('keeps the last content in place, ignoring taps, until the closing animation ends', async () => {
    const view = await render(<Pair first />);
    await advance(400);

    await view.rerender(<Pair first={false} text="Emptied" />);
    await advance(80);
    expect(screen.getByText('First')).toBeTruthy();
    expect(screen.queryByText('Emptied')).toBeNull();
    expect(screen.getByTestId('first').props.pointerEvents).toBe('none');

    await advance(400);
    expect(screen.queryByText('First')).toBeNull();
  });

  it('opens a second overlay only once the one closing in the same update is gone', async () => {
    const view = await render(<Pair first />);
    await advance(400);

    await view.rerender(<Pair first={false} second />);
    await advance(80);
    expect(screen.queryByText('Second')).toBeNull();

    await advance(400);
    expect(screen.queryByText('First')).toBeNull();
    expect(screen.getByText('Second')).toBeTruthy();
  });

  it('stays open when reopened while closing', async () => {
    const view = await render(<Pair first />);
    await advance(400);
    await view.rerender(<Pair first={false} />);
    await advance(80);
    await view.rerender(<Pair first />);
    await advance(600);
    expect(screen.getByText('First')).toBeTruthy();
    expect(screen.getByTestId('first').props.pointerEvents).toBe('auto');
  });

  it('does not block other overlays when removed while closing', async () => {
    const view = await render(<Pair first />);
    await advance(400);
    await view.rerender(<Pair first={false} second />);
    await advance(80);
    await view.rerender(
      <OverlayModal visible onClose={jest.fn()} variant="dialog">
        <Text>Second</Text>
      </OverlayModal>,
    );
    await advance(400);
    expect(screen.getByText('Second')).toBeTruthy();
  });
});
