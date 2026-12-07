/// <reference lib="webworker" />
// Runs the pure rules engine off the main thread so dragging and panning stay smooth.
import { analyseSite, type SiteInput } from './envelope';
import { generateDesign, type DesignKind, type DesignParams } from './designs';

export interface Job { id: number; input: SiteInput; params: Record<DesignKind, DesignParams> }

self.onmessage = (e: MessageEvent<Job>) => {
  const { id, input, params } = e.data;
  try {
    const t0 = performance.now();
    const site = analyseSite(input);
    const designs = { tower: generateDesign(site, params.tower), slab: generateDesign(site, params.slab) };
    const { planeCache: _drop, ...plain } = site; // cache is large and only needed inside the engine
    postMessage({ id, site: plain, designs, ms: performance.now() - t0 });
  } catch (err) {
    postMessage({ id, error: String(err) });
  }
};
