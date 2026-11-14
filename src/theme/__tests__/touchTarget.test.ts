/** The minimum tap size follows each platform's guideline: 44 pt on iOS, 48 dp on Android. */
describe('MIN_TOUCH_TARGET', () => {
  it.each([
    ['ios', 44],
    ['android', 48],
  ])('is %s → %i', (os, expected) => {
    jest.isolateModules(() => {
      jest.doMock('react-native', () => ({ Platform: { OS: os } }));
      // eslint-disable-next-line @typescript-eslint/no-require-imports
      const { MIN_TOUCH_TARGET } = require('../colors') as typeof import('../colors');
      expect(MIN_TOUCH_TARGET).toBe(expected);
    });
  });
});
