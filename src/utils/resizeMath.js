export const MAX_DIMENSION = 16384;
export const MAX_MEGAPIXELS = 100;
export const MAX_PIXELS = MAX_MEGAPIXELS * 1_000_000;

/**
 * Validates that a value is a positive finite integer within [1, max].
 */
function parsePositiveInt(value, name, max = MAX_DIMENSION) {
  const num = Number(value);
  if (!Number.isFinite(num) || !Number.isInteger(num) || num < 1 || num > max) {
    throw new Error(`${name} must be an integer between 1 and ${max}.`);
  }
  return num;
}

/**
 * Computes deterministic target dimensions for image resizing.
 *
 * @param {Object} params
 * @param {number} params.srcW - Oriented source width in px (positive integer)
 * @param {number} params.srcH - Oriented source height in px (positive integer)
 * @param {'off'|'percentage'|'custom'|'fit'} [params.mode='off']
 * @param {Object} [params.options={}]
 * @returns {{ width: number, height: number, skipped: boolean }}
 */
export function computeTargetSize({ srcW, srcH, mode = 'off', options = {} }) {
  if (!Number.isInteger(srcW) || srcW < 1 || !Number.isInteger(srcH) || srcH < 1) {
    throw new Error('Source image dimensions must be positive integers.');
  }

  if (!mode || mode === 'off') {
    return { width: srcW, height: srcH, skipped: true };
  }

  if (srcW > MAX_DIMENSION || srcH > MAX_DIMENSION || srcW * srcH > MAX_PIXELS) {
    throw new Error(
      `Image dimensions (${srcW}×${srcH}) exceed the maximum supported limit of ${MAX_DIMENSION}px per side or ${MAX_MEGAPIXELS} megapixels.`
    );
  }

  const dontEnlarge = options?.dontEnlarge !== false;
  let width = srcW;
  let height = srcH;

  if (mode === 'percentage') {
    const pct = Number(options?.percentage);
    if (!Number.isFinite(pct) || pct < 1 || pct > 400) {
      throw new Error('Percentage must be between 1 and 400.');
    }
    if (pct === 100) {
      return { width: srcW, height: srcH, skipped: true };
    }
    width = Math.max(1, Math.round((srcW * pct) / 100));
    height = Math.max(1, Math.round((srcH * pct) / 100));
  } else if (mode === 'custom') {
    const lockAspect = options?.lockAspect !== false;
    const hasW = options?.width !== undefined && options?.width !== null && options?.width !== '';
    const hasH = options?.height !== undefined && options?.height !== null && options?.height !== '';

    if (lockAspect) {
      if (!hasW && !hasH) {
        throw new Error('Specify width or height for custom resize.');
      }

      const useWidth =
        hasW && (!hasH || options?.primaryAxis !== 'height');

      if (useWidth) {
        const reqW = parsePositiveInt(options.width, 'Width');
        width = reqW;
        height = Math.max(1, Math.round((srcH * reqW) / srcW));
      } else {
        const reqH = parsePositiveInt(options.height, 'Height');
        height = reqH;
        width = Math.max(1, Math.round((srcW * reqH) / srcH));
      }

      if (dontEnlarge && (width > srcW || height > srcH)) {
        return { width: srcW, height: srcH, skipped: true };
      }
    } else {
      if (!hasW || !hasH) {
        throw new Error('Both width and height are required when aspect ratio lock is off.');
      }
      width = parsePositiveInt(options.width, 'Width');
      height = parsePositiveInt(options.height, 'Height');

      if (dontEnlarge && (width > srcW || height > srcH)) {
        return { width: srcW, height: srcH, skipped: true };
      }
    }
  } else if (mode === 'fit') {
    const maxDim = parsePositiveInt(options?.maxDimension, 'Max dimension');
    const longest = Math.max(srcW, srcH);

    if (dontEnlarge && longest <= maxDim) {
      return { width: srcW, height: srcH, skipped: true };
    }

    if (srcW >= srcH) {
      width = maxDim;
      height = Math.max(1, Math.round((srcH * maxDim) / srcW));
    } else {
      height = maxDim;
      width = Math.max(1, Math.round((srcW * maxDim) / srcH));
    }
  } else {
    throw new Error(`Unsupported resize mode: ${mode}`);
  }

  if (!Number.isFinite(width) || !Number.isFinite(height) || width < 1 || height < 1) {
    throw new Error('Computed target dimensions are invalid.');
  }

  if (width > MAX_DIMENSION || height > MAX_DIMENSION || width * height > MAX_PIXELS) {
    throw new Error(
      `Target dimensions (${width}×${height}) exceed the maximum supported limit of ${MAX_DIMENSION}px per side or ${MAX_MEGAPIXELS} megapixels.`
    );
  }

  const skipped = width === srcW && height === srcH;
  return { width, height, skipped };
}
