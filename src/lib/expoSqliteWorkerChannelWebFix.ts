/* eslint-disable @typescript-eslint/no-explicit-any */
// Web only. A drop-in replacement for expo-sqlite 57.0.4's `web/WorkerChannel.ts`, swapped in by
// `metro.config.js` for every `./WorkerChannel` import inside `expo-sqlite/web/` (the main-thread
// `SQLiteModule.ts` and the `worker.ts` web worker). It must stay a full copy with all four exports:
// Metro caches resolutions per importing *folder*, so both files always get the same module.
//
// Upstream bug fixed here (in `sendWorkerResult`): the reply length of a *synchronous* call was
// written with `uint8Array.set(new Uint32Array([length]), 0)`, which copies the number into a single
// byte, so the main thread read `length % 256`. Every sync reply of 256+ bytes was cut short and
// failed with "Unexpected end of JSON input" / "Unterminated string in JSON". Drizzle runs every
// query through the sync API, so as soon as a stored row grew past that size, reading it broke on
// web — first visible as the App Lock gate failing to load its settings.
//
// Also: a sync reply bigger than the 1 MB shared buffer now comes back as an error instead of
// throwing inside the worker and freezing the page until "Sync operation timeout". And a sync
// error now carries its message (upstream serialized the Error object to `{}`).
//
// Everything else is upstream's code, unchanged. Remove this file and its metro.config.js entry
// once expo-sqlite ships a fix (check `sendWorkerResult` in node_modules/expo-sqlite/web/WorkerChannel.ts).

// ---- Upstream `Deferred` (web/Deferred.ts) ----
class Deferred<T = any> {
  promise: Promise<T>;
  private resolveCallback!: (value: T | PromiseLike<T>) => void;
  private rejectCallback!: (reason?: any) => void;

  constructor() {
    this.promise = new Promise<T>((resolve, reject) => {
      this.resolveCallback = resolve;
      this.rejectCallback = reject;
    });
  }

  resolve(value: T) {
    this.resolveCallback(value);
  }

  reject(reason: any) {
    this.rejectCallback(reason);
  }

  getPromise(): Promise<T> {
    return this.promise;
  }
}

// ---- Upstream `SyncSerializer` (web/SyncSerializer.ts) ----
const UINT8ARRAY_TYPE = '__uint8array__';

function isUint8ArrayMarker(value: any): value is { data: number[] } {
  return (
    value !== null &&
    typeof value === 'object' &&
    UINT8ARRAY_TYPE in value &&
    Array.isArray(value.data)
  );
}

function serialize(value: any): string {
  return JSON.stringify(value, (_, v) => {
    if (v instanceof Uint8Array) {
      return { [UINT8ARRAY_TYPE]: true, data: Array.from(v) };
    }
    return v;
  });
}

function deserialize<T>(json: string): T {
  return JSON.parse(json, (_, value) => {
    if (isUint8ArrayMarker(value)) {
      return new Uint8Array(value.data);
    }
    return value;
  });
}

// ---- `WorkerChannel` ----
let messageId = 0;
const deferredMap = new Map<number, Deferred>();
const PENDING = 1;
const RESOLVED = 2;
/** The reply starts with its byte length as a little-endian uint32. */
const LENGTH_PREFIX_BYTES = 4;

let hasWarnedSync = false;

/**
 * For worker to send result to the main thread.
 */
export function sendWorkerResult({
  id,
  result,
  error,
  syncTrait,
}: {
  id: number;
  result: any;
  error: Error | null;
  syncTrait?: {
    lockBuffer: SharedArrayBuffer;
    resultBuffer: SharedArrayBuffer;
  };
}) {
  if (syncTrait) {
    const { lockBuffer, resultBuffer } = syncTrait;
    const lock = new Int32Array(lockBuffer);
    const capacity = resultBuffer.byteLength - LENGTH_PREFIX_BYTES;
    const payload = error != null ? { error: error.message || String(error) } : { result };
    let resultBytes = new TextEncoder().encode(serialize(payload));
    if (resultBytes.length > capacity) {
      resultBytes = new TextEncoder().encode(
        serialize({
          error: `SQLite result too large for a synchronous call (${resultBytes.length} bytes, limit ${capacity}). Use the async API.`,
        }),
      );
    }
    // The fix: a real 32-bit length, matching the main thread's `new Uint32Array(buffer, 0, 1)` read.
    new DataView(resultBuffer).setUint32(0, resultBytes.length, true);
    new Uint8Array(resultBuffer).set(resultBytes, LENGTH_PREFIX_BYTES);
    Atomics.store(lock, 0, RESOLVED);
  } else {
    if (result) {
      self.postMessage({ id, result });
    } else {
      self.postMessage({ id, error });
    }
  }
}

/**
 * For main thread to handle worker messages.
 */
export function workerMessageHandler(event: MessageEvent) {
  const { id, result, error, isSync } = event.data;
  if (!isSync) {
    const deferred = deferredMap.get(id);
    if (deferred) {
      if (error) {
        deferred.reject(new Error(error));
      } else {
        deferred.resolve(result);
      }
      deferredMap.delete(id);
    }
  }
}

/**
 * For main thread to invoke worker function asynchronously.
 */
export async function invokeWorkerAsync(worker: Worker, type: string, data: any): Promise<any> {
  const id = messageId++;
  const deferred = new Deferred<any>();
  deferredMap.set(id, deferred);
  worker.postMessage({ type, id, data, isSync: false });
  return deferred.getPromise();
}

/**
 * For main thread to invoke worker function synchronously.
 */
export function invokeWorkerSync(worker: Worker, type: string, data: any): any {
  if (__DEV__ && !hasWarnedSync) {
    console.warn(
      'Using synchronous SQLite operations can cause significant performance impact. Consider using async operations instead.',
    );
    hasWarnedSync = true;
  }

  const id = messageId++;
  const lockBuffer = new SharedArrayBuffer(4);
  const lock = new Int32Array(lockBuffer);
  const resultBuffer = new SharedArrayBuffer(1024 * 1024);
  const resultArray = new Uint8Array(resultBuffer);

  Atomics.store(lock, 0, PENDING);
  worker.postMessage({
    type,
    id,
    data,
    isSync: true,
    lockBuffer,
    resultBuffer,
  });

  let i = 0;
  const useAtomicsPause = typeof (Atomics as any).pause === 'function';
  while (Atomics.load(lock, 0) === PENDING) {
    ++i;

    if (useAtomicsPause) {
      if (i > 1_000_000) {
        throw new Error('Sync operation timeout');
      }
      (Atomics as any).pause();
    } else {
      // NOTE(kudo): Unfortunate for the busy loop,
      // because we don't have a way for main thread to yield its execution to other callbacks.
      if (i > 1000_000_000) {
        throw new Error('Sync operation timeout');
      }
    }
  }

  const length = new Uint32Array(resultArray.buffer, 0, 1)[0];
  const resultCopy = new Uint8Array(length);
  resultCopy.set(new Uint8Array(resultArray.buffer, LENGTH_PREFIX_BYTES, length));
  const resultJson = new TextDecoder().decode(resultCopy);
  const { result, error } = deserialize<{ result: any; error?: string }>(resultJson);
  if (error) throw new Error(error);
  return result;
}
