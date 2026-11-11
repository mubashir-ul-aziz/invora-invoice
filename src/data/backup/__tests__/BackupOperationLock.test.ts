import { BackupOperationLock } from '../BackupOperationLock';

function deferred() {
  let resolve: () => void = () => undefined;
  const promise = new Promise<void>((r) => {
    resolve = r;
  });
  return { promise, resolve };
}

describe('BackupOperationLock', () => {
  it('runs queued operations one at a time, in order', async () => {
    const lock = new BackupOperationLock();
    const order: string[] = [];
    const gate = deferred();

    const first = lock.run('drive_backup', async () => {
      order.push('first:start');
      await gate.promise;
      order.push('first:end');
    });
    const second = lock.run('restore', async () => {
      order.push('second');
    });

    await Promise.resolve();
    expect(lock.current()).toBe('drive_backup');
    gate.resolve();
    await Promise.all([first, second]);

    expect(order).toEqual(['first:start', 'first:end', 'second']);
    expect(lock.isBusy()).toBe(false);
  });

  it('tryRun skips while anything runs, and runs once idle', async () => {
    const lock = new BackupOperationLock();
    const gate = deferred();
    const running = lock.run('restore', () => gate.promise);

    await expect(lock.tryRun('auto_backup', async () => 'ran')).resolves.toEqual({ ran: false });
    gate.resolve();
    await running;

    await expect(lock.tryRun('auto_backup', async () => 'ran')).resolves.toEqual({ ran: true, value: 'ran' });
  });

  it('releases the lock when an operation throws', async () => {
    const lock = new BackupOperationLock();
    await expect(lock.run('export', async () => Promise.reject(new Error('boom')))).rejects.toThrow('boom');

    expect(lock.isBusy()).toBe(false);
    await expect(lock.run('export', async () => 'ok')).resolves.toBe('ok');
  });

  it('notifies idle listeners when the last operation finishes', async () => {
    const lock = new BackupOperationLock();
    const onIdle = jest.fn();
    lock.onIdle(onIdle);

    await Promise.all([lock.run('export', async () => undefined), lock.run('restore', async () => undefined)]);

    expect(onIdle).toHaveBeenCalledTimes(1);
  });
});
