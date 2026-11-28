import { computeTargetSize } from '../../utils/resizeMath';

/**
 * Vector & SVG Optimization Engine
 * Strips editor garbage, minifies XML, and executes vector-to-raster transmutation off-thread.
 */

/**
 * Minifies raw SVG XML string.
 */
export function minifySvg(svgString) {
  let cleaned = svgString;

  // Remove XML declaration and DOCTYPE
  cleaned = cleaned.replace(/<\?xml[\s\S]*?\?>/gi, '');
  cleaned = cleaned.replace(/<!DOCTYPE[\s\S]*?>/gi, '');

  // Remove comments
  cleaned = cleaned.replace(/<!--[\s\S]*?-->/g, '');

  // Remove editor-specific tags and namespaces (Inkscape, Illustrator, Figma, Sketch)
  cleaned = cleaned.replace(/<metadata[\s\S]*?<\/metadata>/gi, '');
  cleaned = cleaned.replace(/<desc[\s\S]*?<\/desc>/gi, '');
  cleaned = cleaned.replace(/<sodipodi:[\s\S]*?\/>/gi, '');
  cleaned = cleaned.replace(/xmlns:(inkscape|sodipodi|sketch|i|adobe)=".+?"/gi, '');
  cleaned = cleaned.replace(/(inkscape|sodipodi):[a-z0-9-]+=".+?"/gi, '');

  // Collapse multiple whitespaces and trim tags
  cleaned = cleaned.replace(/>\s+</g, '><');
  cleaned = cleaned.replace(/\s{2,}/g, ' ');

  // Trim numbers precision to 3 decimals inside path data
  cleaned = cleaned.replace(/(\d+\.\d{3})\d+/g, '$1');

  return cleaned.trim();
}

/**
 * Renders SVG directly at target dimensions using OffscreenCanvas in the worker.
 */
export async function svgToRaster(svgBuffer, targetMime = 'image/png', resize = null, quality = 0.85) {
  const blob = new Blob([svgBuffer], { type: 'image/svg+xml' });
  let probeBitmap = null;
  let rasterBitmap = null;

  try {
    probeBitmap = await createImageBitmap(blob);
    const srcW = Math.max(1, probeBitmap.width || 512);
    const srcH = Math.max(1, probeBitmap.height || 512);
    probeBitmap.close();
    probeBitmap = null;

    const isResizeActive = Boolean(resize && resize.mode && resize.mode !== 'off');
    let width = Math.max(1, Math.round(srcW * 2));
    let height = Math.max(1, Math.round(srcH * 2));

    if (isResizeActive) {
      const computed = computeTargetSize({
        srcW,
        srcH,
        mode: resize.mode,
        options: resize,
      });
      width = computed.width;
      height = computed.height;
    }

    // Rasterize SVG directly at target dimensions for maximum sharpness
    try {
      rasterBitmap = await createImageBitmap(blob, {
        resizeWidth: width,
        resizeHeight: height,
        resizeQuality: 'high',
      });
    } catch {
      rasterBitmap = await createImageBitmap(blob);
    }

    const isJpeg = targetMime === 'image/jpeg';
    const offscreen = new OffscreenCanvas(width, height);
    const ctx = offscreen.getContext('2d', { alpha: !isJpeg });
    if (!ctx) {
      throw new Error('Failed to acquire OffscreenCanvas context for SVG rasterization.');
    }

    if (isJpeg) {
      ctx.fillStyle = '#FFFFFF';
      ctx.fillRect(0, 0, width, height);
    }

    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(rasterBitmap, 0, 0, width, height);

    const outBlob = await offscreen.convertToBlob({
      type: targetMime,
      quality: targetMime === 'image/png' ? undefined : quality,
    });
    const outputBuffer = await outBlob.arrayBuffer();

    return {
      outputBuffer,
      outputMimeType: targetMime,
      extraMeta: {
        width,
        height,
        srcWidth: srcW,
        srcHeight: srcH,
        format: `${targetMime.replace('image/', '').toUpperCase()} (Rasterized Vector)`,
      },
    };
  } finally {
    if (probeBitmap && typeof probeBitmap.close === 'function') {
      try { probeBitmap.close(); } catch { /* ignore */ }
    }
    if (rasterBitmap && typeof rasterBitmap.close === 'function') {
      try { rasterBitmap.close(); } catch { /* ignore */ }
    }
  }
}

/**
 * Main SVG Transmute Pipeline
 */
export async function executeSvgTransmute(buffer, targetFormat = 'SVG', resize = null, quality = 0.85) {
  const upper = (targetFormat || 'SVG').toUpperCase();
  if (upper === 'PNG' || upper.includes('PNG')) {
    return svgToRaster(buffer, 'image/png', resize, quality);
  }
  if (upper === 'WEBP' || upper.includes('WEBP')) {
    return svgToRaster(buffer, 'image/webp', resize, quality);
  }
  if (upper === 'JPEG' || upper === 'JPG' || upper.includes('JPEG')) {
    return svgToRaster(buffer, 'image/jpeg', resize, quality);
  }

  // Minified SVG
  const decoder = new TextDecoder('utf-8');
  const svgText = decoder.decode(buffer);
  const minified = minifySvg(svgText);

  const encoder = new TextEncoder();
  const outputBuffer = encoder.encode(minified).buffer;

  return {
    outputBuffer,
    outputMimeType: 'image/svg+xml',
    extraMeta: {
      format: 'Minified SVG',
      originalLength: svgText.length,
      optimizedLength: minified.length,
    },
  };
}
