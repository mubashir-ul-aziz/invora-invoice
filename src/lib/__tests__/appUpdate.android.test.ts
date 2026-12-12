const mockCheckNeedsUpdate = jest.fn();
const mockStartUpdate = jest.fn();

jest.mock('sp-react-native-in-app-updates', () => ({
  __esModule: true,
  default: jest.fn().mockImplementation(() => ({
    checkNeedsUpdate: mockCheckNeedsUpdate,
    startUpdate: mockStartUpdate,
  })),
  IAUUpdateKind: { FLEXIBLE: 0, IMMEDIATE: 1 },
}));

jest.mock('expo-application', () => ({ nativeBuildVersion: '12' }));

// Imported by its `.android` name: Jest resolves the plain name to the iOS/web no-op.
import { compareVersionCodes, promptImmediateUpdateIfAvailable } from '../appUpdate.android';

beforeEach(() => {
  mockCheckNeedsUpdate.mockReset();
  mockStartUpdate.mockReset().mockResolvedValue(undefined);
});

describe('Play in-app update (Android)', () => {
  it('opens the IMMEDIATE update flow when Play has a newer build', async () => {
    mockCheckNeedsUpdate.mockResolvedValue({ shouldUpdate: true, other: { isImmediateUpdateAllowed: true } });

    await promptImmediateUpdateIfAvailable();

    expect(mockCheckNeedsUpdate).toHaveBeenCalledWith(
      expect.objectContaining({ curVersion: '12', customVersionComparator: compareVersionCodes }),
    );
    expect(mockStartUpdate).toHaveBeenCalledWith({ updateType: 1 });
  });

  it('does nothing when the installed build is current', async () => {
    mockCheckNeedsUpdate.mockResolvedValue({ shouldUpdate: false, other: { isImmediateUpdateAllowed: false } });
    await promptImmediateUpdateIfAvailable();
    expect(mockStartUpdate).not.toHaveBeenCalled();
  });

  it('does not start a flow Play says is not allowed', async () => {
    mockCheckNeedsUpdate.mockResolvedValue({ shouldUpdate: true, other: { isImmediateUpdateAllowed: false } });
    await promptImmediateUpdateIfAvailable();
    expect(mockStartUpdate).not.toHaveBeenCalled();
  });

  it('swallows Play errors (sideloaded/debug builds, offline)', async () => {
    mockCheckNeedsUpdate.mockRejectedValue(new Error('Install Error(-10): The app is not owned'));
    await expect(promptImmediateUpdateIfAvailable()).resolves.toBeUndefined();
    expect(mockStartUpdate).not.toHaveBeenCalled();
  });

  it('runs one check at a time, so a quick foreground return cannot open the flow twice', async () => {
    let resolveCheck: (value: unknown) => void = () => {};
    mockCheckNeedsUpdate.mockReturnValue(new Promise((resolve) => (resolveCheck = resolve)));

    const first = promptImmediateUpdateIfAvailable();
    await promptImmediateUpdateIfAvailable();
    resolveCheck({ shouldUpdate: true, other: { isImmediateUpdateAllowed: true } });
    await first;

    expect(mockCheckNeedsUpdate).toHaveBeenCalledTimes(1);
    expect(mockStartUpdate).toHaveBeenCalledTimes(1);
  });

  it('compares version codes as integers, not as version names', () => {
    expect(compareVersionCodes('13', '12')).toBe(1);
    expect(compareVersionCodes('9', '10')).toBe(-1);
    expect(compareVersionCodes('12', '12')).toBe(0);
  });
});
