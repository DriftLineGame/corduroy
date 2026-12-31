import { encode, type Raw } from './save';

// Squeezing a save takes about a tenth of a second, which would be a visible hitch on the main thread.
self.onmessage = async (e: MessageEvent<{ n: number; raw: Raw }>) => {
  const { n, raw } = e.data;
  try {
    const data = await encode(raw);
    (self as any).postMessage({ n, data }, [data.buffer]);
  } catch (err) { (self as any).postMessage({ n, error: String((err as Error)?.message ?? err) }); }
};
