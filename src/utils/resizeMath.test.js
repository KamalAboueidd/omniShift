import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { computeTargetSize, MAX_DIMENSION } from './resizeMath.js';

describe('computeTargetSize', () => {
  it('returns original dimensions with skipped=true when mode is off', () => {
    assert.deepEqual(
      computeTargetSize({ srcW: 1920, srcH: 1080, mode: 'off', options: {} }),
      { width: 1920, height: 1080, skipped: true }
    );
  });

  it('computes percentage resize accurately with rounding and min 1px', () => {
    assert.deepEqual(
      computeTargetSize({ srcW: 1000, srcH: 500, mode: 'percentage', options: { percentage: 50 } }),
      { width: 500, height: 250, skipped: false }
    );
    assert.deepEqual(
      computeTargetSize({ srcW: 3, srcH: 3, mode: 'percentage', options: { percentage: 10 } }),
      { width: 1, height: 1, skipped: false }
    );
    assert.deepEqual(
      computeTargetSize({ srcW: 800, srcH: 600, mode: 'percentage', options: { percentage: 100 } }),
      { width: 800, height: 600, skipped: true }
    );
    // Percentage > 100 upscales even when dontEnlarge is ON
    assert.deepEqual(
      computeTargetSize({
        srcW: 800,
        srcH: 600,
        mode: 'percentage',
        options: { percentage: 200, dontEnlarge: true },
      }),
      { width: 1600, height: 1200, skipped: false }
    );
  });

  it('computes fit within max dimension and respects dontEnlarge', () => {
    assert.deepEqual(
      computeTargetSize({ srcW: 4000, srcH: 3000, mode: 'fit', options: { maxDimension: 1920, dontEnlarge: true } }),
      { width: 1920, height: 1440, skipped: false }
    );
    assert.deepEqual(
      computeTargetSize({ srcW: 3000, srcH: 4000, mode: 'fit', options: { maxDimension: 1920, dontEnlarge: true } }),
      { width: 1440, height: 1920, skipped: false }
    );
    assert.deepEqual(
      computeTargetSize({ srcW: 800, srcH: 600, mode: 'fit', options: { maxDimension: 1920, dontEnlarge: true } }),
      { width: 800, height: 600, skipped: true }
    );
    assert.deepEqual(
      computeTargetSize({ srcW: 800, srcH: 600, mode: 'fit', options: { maxDimension: 1920, dontEnlarge: false } }),
      { width: 1920, height: 1440, skipped: false }
    );
  });

  it('computes custom dimensions with lock ON and lock OFF', () => {
    assert.deepEqual(
      computeTargetSize({
        srcW: 1000,
        srcH: 500,
        mode: 'custom',
        options: { width: 300, height: 999, lockAspect: true, primaryAxis: 'width', dontEnlarge: true },
      }),
      { width: 300, height: 150, skipped: false }
    );
    assert.deepEqual(
      computeTargetSize({
        srcW: 1000,
        srcH: 500,
        mode: 'custom',
        options: { width: 999, height: 250, lockAspect: true, primaryAxis: 'height', dontEnlarge: true },
      }),
      { width: 500, height: 250, skipped: false }
    );
    assert.deepEqual(
      computeTargetSize({
        srcW: 1000,
        srcH: 500,
        mode: 'custom',
        options: { width: 300, height: 300, lockAspect: false, dontEnlarge: true },
      }),
      { width: 300, height: 300, skipped: false }
    );
    assert.deepEqual(
      computeTargetSize({
        srcW: 800,
        srcH: 600,
        mode: 'custom',
        options: { width: 1200, height: 900, lockAspect: true, primaryAxis: 'width', dontEnlarge: true },
      }),
      { width: 800, height: 600, skipped: true }
    );
  });

  it('enforces hard cap of 16384px per side and 100 megapixels', () => {
    assert.throws(
      () => computeTargetSize({ srcW: 20000, srcH: 20000, mode: 'fit', options: { maxDimension: 1920 } }),
      /maximum supported limit/i
    );
    assert.throws(
      () => computeTargetSize({ srcW: 5000, srcH: 5000, mode: 'percentage', options: { percentage: 400 } }),
      /maximum supported limit/i
    );
    assert.throws(
      () => computeTargetSize({ srcW: 1000, srcH: 1000, mode: 'custom', options: { width: MAX_DIMENSION + 1, height: 100, lockAspect: false } }),
      /between 1 and 16384/i
    );
  });

  it('rejects invalid inputs', () => {
    assert.throws(() => computeTargetSize({ srcW: 0, srcH: 100, mode: 'fit', options: { maxDimension: 100 } }));
    assert.throws(() => computeTargetSize({ srcW: NaN, srcH: 100, mode: 'percentage', options: { percentage: 50 } }));
    assert.throws(() => computeTargetSize({ srcW: 100, srcH: 100, mode: 'percentage', options: { percentage: 0 } }));
    assert.throws(() => computeTargetSize({ srcW: 100, srcH: 100, mode: 'percentage', options: { percentage: 401 } }));
    assert.throws(() => computeTargetSize({ srcW: 100, srcH: 100, mode: 'custom', options: { width: 50, lockAspect: false } }));
    assert.throws(() => computeTargetSize({ srcW: 100, srcH: 100, mode: 'unknown', options: {} }));
  });
});
