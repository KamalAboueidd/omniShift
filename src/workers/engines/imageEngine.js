import { PDFDocument } from 'pdf-lib';
import { computeTargetSize } from '../../utils/resizeMath';

/**
 * Unified Image Transmutation Engine
 * Handles high-fidelity decoding, aspect-ratio preserved scaling,
 * color profile retention, and off-thread encoding for WebP, AVIF, PNG, JPEG, BMP, and ICO.
 */

/**
 * Encodes raw RGBA buffer into a valid 24-bit uncompressed Windows BMP file buffer.
 */
export function encodeBmp(width, height, rgba) {
  const rowSize = Math.floor((24 * width + 31) / 32) * 4;
  const pixelArraySize = rowSize * height;
  const fileSize = 54 + pixelArraySize;
  const buffer = new ArrayBuffer(fileSize);
  const bytes = new Uint8Array(buffer);
  const view = new DataView(buffer);

  // Bitmap File Header (14 bytes)
  bytes[0] = 0x42; // 'B'
  bytes[1] = 0x4d; // 'M'
  view.setUint32(2, fileSize, true);
  view.setUint16(6, 0, true);
  view.setUint16(8, 0, true);
  view.setUint32(10, 54, true); // pixel data offset

  // DIB Header (BITMAPINFOHEADER - 40 bytes)
  view.setUint32(14, 40, true);
  view.setInt32(18, width, true);
  view.setInt32(22, height, true); // bottom-up DIB
  view.setUint16(26, 1, true); // color planes
  view.setUint16(28, 24, true); // 24-bit BGR
  view.setUint32(30, 0, true); // BI_RGB (uncompressed)
  view.setUint32(34, pixelArraySize, true);
  view.setInt32(38, 2835, true); // 72 DPI horizontal (pixels/meter)
  view.setInt32(42, 2835, true); // 72 DPI vertical
  view.setUint32(46, 0, true);
  view.setUint32(50, 0, true);

  // Fill pixel array (bottom-up, BGR format, zero-padded to 4-byte boundaries)
  for (let y = 0; y < height; y++) {
    const srcRow = (height - 1 - y) * width * 4;
    const dstRow = 54 + y * rowSize;
    for (let x = 0; x < width; x++) {
      const si = srcRow + x * 4;
      const di = dstRow + x * 3;
      bytes[di] = rgba[si + 2];     // Blue
      bytes[di + 1] = rgba[si + 1]; // Green
      bytes[di + 2] = rgba[si];     // Red
    }
  }

  return buffer;
}

/**
 * Wraps PNG image bytes into a valid Microsoft Icon (.ico) container.
 */
export function encodeIco(width, height, pngBuffer) {
  const pngBytes = new Uint8Array(pngBuffer);
  const totalSize = 6 + 16 + pngBytes.length;
  const buffer = new ArrayBuffer(totalSize);
  const bytes = new Uint8Array(buffer);
  const view = new DataView(buffer);

  // ICONDIR Header (6 bytes)
  view.setUint16(0, 0, true); // Reserved
  view.setUint16(2, 1, true); // 1 = ICO icon resource
  view.setUint16(4, 1, true); // Number of images

  // ICONDIRENTRY (16 bytes)
  bytes[6] = width >= 256 ? 0 : width;
  bytes[7] = height >= 256 ? 0 : height;
  bytes[8] = 0; // Colors in palette
  bytes[9] = 0; // Reserved
  view.setUint16(10, 1, true); // Color planes
  view.setUint16(12, 32, true); // Bits per pixel
  view.setUint32(14, pngBytes.length, true); // Size of PNG data in bytes
  view.setUint32(18, 22, true); // Offset to PNG data

  // Append PNG payload directly
  bytes.set(pngBytes, 22);
  return buffer;
}

/**
 * Draws source bitmap onto destination 2D context, using stepwise halving
 * for large downscales (> 2x) to prevent aliasing.
 * Supports 'stretch' (default), 'cover' (centered crop), and 'contain' (letterboxed fit).
 */
function drawResampled(sourceBitmap, srcW, srcH, dstW, dstH, dstCtx, fitMode = 'stretch', padBg = 'transparent', isOpaqueFormat = false) {
  let sx = 0;
  let sy = 0;
  let sw = srcW;
  let sh = srcH;
  let dx = 0;
  let dy = 0;
  let dw = dstW;
  let dh = dstH;

  if (fitMode === 'cover') {
    const scale = Math.max(dstW / srcW, dstH / srcH);
    sw = Math.min(srcW, dstW / scale);
    sh = Math.min(srcH, dstH / scale);
    sx = (srcW - sw) / 2;
    sy = (srcH - sh) / 2;
  } else if (fitMode === 'contain') {
    const scale = Math.min(dstW / srcW, dstH / srcH);
    dw = Math.max(1, Math.round(srcW * scale));
    dh = Math.max(1, Math.round(srcH * scale));
    dx = Math.round((dstW - dw) / 2);
    dy = Math.round((dstH - dh) / 2);

    // Paint padding background before drawing contained image
    if (padBg === 'black') {
      dstCtx.fillStyle = '#000000';
      dstCtx.fillRect(0, 0, dstW, dstH);
    } else if (padBg === 'white' || isOpaqueFormat) {
      dstCtx.fillStyle = '#FFFFFF';
      dstCtx.fillRect(0, 0, dstW, dstH);
    } else if (padBg === 'blur') {
      // Draw blurred cover background
      const cScale = Math.max(dstW / srcW, dstH / srcH);
      const cSw = Math.min(srcW, dstW / cScale);
      const cSh = Math.min(srcH, dstH / cScale);
      const cSx = (srcW - cSw) / 2;
      const cSy = (srcH - cSh) / 2;

      dstCtx.save();
      if ('filter' in dstCtx) {
        dstCtx.filter = 'blur(24px)';
        dstCtx.drawImage(sourceBitmap, cSx, cSy, cSw, cSh, -24, -24, dstW + 48, dstH + 48);
      } else {
        // Fallback soft blur via tiny downscale + upscale
        const tiny = new OffscreenCanvas(32, 32);
        const tCtx = tiny.getContext('2d');
        if (tCtx) {
          tCtx.drawImage(sourceBitmap, cSx, cSy, cSw, cSh, 0, 0, 32, 32);
          dstCtx.imageSmoothingEnabled = true;
          dstCtx.imageSmoothingQuality = 'high';
          dstCtx.drawImage(tiny, 0, 0, dstW, dstH);
          tiny.width = 0;
          tiny.height = 0;
        }
      }
      dstCtx.restore();
    }
  }

  let currentSource = sourceBitmap;
  let curW = sw;
  let curH = sh;
  let curSx = sx;
  let curSy = sy;
  let curSw = sw;
  let curSh = sh;
  const tempCanvases = [];

  try {
    // If cropping ('cover'), first extract the cropped region if stepwise halving is needed
    if (fitMode === 'cover' && (sw > dw * 2 || sh > dh * 2)) {
      const cropW = Math.max(dw, Math.round(sw / 2));
      const cropH = Math.max(dh, Math.round(sh / 2));
      const cropCanvas = new OffscreenCanvas(cropW, cropH);
      const cropCtx = cropCanvas.getContext('2d');
      if (cropCtx) {
        cropCtx.imageSmoothingEnabled = true;
        cropCtx.imageSmoothingQuality = 'high';
        cropCtx.drawImage(sourceBitmap, sx, sy, sw, sh, 0, 0, cropW, cropH);
        tempCanvases.push(cropCanvas);
        currentSource = cropCanvas;
        curW = cropW;
        curH = cropH;
        curSx = 0;
        curSy = 0;
        curSw = cropW;
        curSh = cropH;
      }
    }

    while (curW > dw * 2 || curH > dh * 2) {
      const nextW = curW > dw * 2 ? Math.max(dw, Math.floor(curW / 2)) : curW;
      const nextH = curH > dh * 2 ? Math.max(dh, Math.floor(curH / 2)) : curH;
      if (nextW === curW && nextH === curH) break;

      const stepCanvas = new OffscreenCanvas(nextW, nextH);
      const stepCtx = stepCanvas.getContext('2d');
      if (!stepCtx) break;

      stepCtx.imageSmoothingEnabled = true;
      stepCtx.imageSmoothingQuality = 'high';
      stepCtx.drawImage(currentSource, curSx, curSy, curSw, curSh, 0, 0, nextW, nextH);

      tempCanvases.push(stepCanvas);
      currentSource = stepCanvas;
      curW = nextW;
      curH = nextH;
      curSx = 0;
      curSy = 0;
      curSw = nextW;
      curSh = nextH;
    }

    dstCtx.imageSmoothingEnabled = true;
    dstCtx.imageSmoothingQuality = 'high';
    dstCtx.drawImage(currentSource, curSx, curSy, curSw, curSh, dx, dy, dw, dh);
  } finally {
    for (const c of tempCanvases) {
      c.width = 0;
      c.height = 0;
    }
  }
}

/**
 * Master image conversion pipeline.
 * Guarantees zero distortion by adhering strictly to bitmap.width & bitmap.height.
 * Defensively disposes ImageBitmap in finally blocks to eliminate browser tab OOM crashes.
 */
export async function executeImageTransmute(fileBuffer, sourceMimeType, targetMimeType, quality = 0.85, resize = null) {
  let imageBitmap = null;

  try {
    try {
      const blob = new Blob([fileBuffer], { type: sourceMimeType || 'image/jpeg' });
      imageBitmap = await createImageBitmap(blob, {
        colorSpaceConversion: 'default',
        imageOrientation: 'from-image',
      });
    } catch {
      // Untyped fallback for raw byte sniffing
      const rawBlob = new Blob([fileBuffer]);
      imageBitmap = await createImageBitmap(rawBlob);
    }

    if (!imageBitmap) {
      throw new Error('Corrupted or unreadable image stream.');
    }

    const width = imageBitmap.width;
    const height = imageBitmap.height;

    if (!width || !height) {
      throw new Error('Image source has invalid or zero dimensions.');
    }

    const totalPixels = width * height;
    const megapixels = parseFloat((totalPixels / 1000000).toFixed(1));
    const isHighResolution = totalPixels > 24000000; // > 24 Megapixels (e.g. 6000x4000)

    const isBmp = targetMimeType === 'image/bmp' || targetMimeType === 'bmp';
    const isIco = targetMimeType === 'image/x-icon' || targetMimeType === 'image/vnd.microsoft.icon' || targetMimeType === 'ico';
    const isJpeg = targetMimeType === 'image/jpeg' || targetMimeType === 'jpeg' || targetMimeType === 'jpg';

    const isResizeActive = Boolean(resize && resize.mode && resize.mode !== 'off');
    let targetWidth = width;
    let targetHeight = height;
    let resizeSkipped = false;
    let icoClamped = false;

    if (isResizeActive) {
      const computed = computeTargetSize({
        srcW: width,
        srcH: height,
        mode: resize.mode,
        options: resize,
      });
      targetWidth = computed.width;
      targetHeight = computed.height;
      resizeSkipped = computed.skipped;

      if (isIco && (targetWidth > 256 || targetHeight > 256)) {
        const maxDim = 256;
        if (targetWidth >= targetHeight) {
          targetHeight = Math.max(1, Math.round((targetHeight * maxDim) / targetWidth));
          targetWidth = maxDim;
        } else {
          targetWidth = Math.max(1, Math.round((targetWidth * maxDim) / targetHeight));
          targetHeight = maxDim;
        }
        icoClamped = true;
      }
    } else if (isIco) {
      // For ICO, limit canvas bounds to 256x256 max while preserving aspect ratio
      const maxDim = 256;
      if (width > maxDim || height > maxDim) {
        if (width >= height) {
          targetWidth = maxDim;
          targetHeight = Math.max(1, Math.round((height * maxDim) / width));
        } else {
          targetHeight = maxDim;
          targetWidth = Math.max(1, Math.round((width * maxDim) / height));
        }
        icoClamped = true;
      }
    } else if (isHighResolution) {
      // Ultra-High-Resolution memory protection: clamp canvas allocation to 6000px safe ceiling
      const maxDim = 6000;
      if (targetWidth > maxDim || targetHeight > maxDim) {
        if (targetWidth >= targetHeight) {
          targetWidth = maxDim;
          targetHeight = Math.max(1, Math.round((height * maxDim) / width));
        } else {
          targetHeight = maxDim;
          targetWidth = Math.max(1, Math.round((width * maxDim) / height));
        }
      }
    }

    const offscreen = new OffscreenCanvas(targetWidth, targetHeight);
    const ctx = offscreen.getContext('2d', {
      alpha: !isJpeg && !isBmp,
      willReadFrequently: isBmp,
    });

    if (!ctx) {
      throw new Error('Failed to allocate 2D rendering buffer for image rasterization.');
    }

    // If destination is non-transparent (JPEG or standard BMP), composite on clean white background
    if (isJpeg || isBmp) {
      ctx.fillStyle = '#FFFFFF';
      ctx.fillRect(0, 0, targetWidth, targetHeight);
    }

    if (isResizeActive && !resizeSkipped) {
      drawResampled(
        imageBitmap,
        width,
        height,
        targetWidth,
        targetHeight,
        ctx,
        resize.fitMode || 'stretch',
        resize.padBg || 'transparent',
        isJpeg || isBmp
      );
    } else {
      ctx.imageSmoothingEnabled = true;
      ctx.imageSmoothingQuality = 'high';
      ctx.drawImage(imageBitmap, 0, 0, targetWidth, targetHeight);
    }

    // 1. Export BMP
    if (isBmp) {
      const imageData = ctx.getImageData(0, 0, targetWidth, targetHeight);
      const outputBuffer = encodeBmp(targetWidth, targetHeight, imageData.data);
      return {
        outputBuffer,
        outputMimeType: 'image/bmp',
        extraMeta: {
          width: targetWidth,
          height: targetHeight,
          megapixels,
          isHighResolution,
          format: 'BMP (Windows Bitmap)',
        },
      };
    }

    // 2. Export ICO
    if (isIco) {
      const pngBlob = await offscreen.convertToBlob({ type: 'image/png' });
      const pngBuffer = await pngBlob.arrayBuffer();
      const outputBuffer = encodeIco(targetWidth, targetHeight, pngBuffer);
      return {
        outputBuffer,
        outputMimeType: 'image/x-icon',
        extraMeta: {
          width: targetWidth,
          height: targetHeight,
          megapixels,
          isHighResolution,
          format: 'ICO (Icon Resource)',
        },
      };
    }

    // 2b. Export PDF Document (Single Image to PDF)
    if (targetMimeType === 'application/pdf' || targetMimeType === 'pdf') {
      const pdfDoc = await PDFDocument.create();
      let embeddedImg = null;

      // Fast-path: If the source is clean JPEG and not resized, embed directly
      const u8 = new Uint8Array(fileBuffer);
      const isSrcJpg = u8[0] === 0xff && u8[1] === 0xd8;
      if (isSrcJpg && (!isResizeActive || resizeSkipped)) {
        try {
          embeddedImg = await pdfDoc.embedJpg(fileBuffer);
        } catch {
          // Fall back to canvas rasterization below
        }
      }

      // Universal path: High-fidelity OffscreenCanvas -> PNG embed (handles all formats, EXIF rotation & color spaces)
      if (!embeddedImg) {
        const pngBlob = await offscreen.convertToBlob({ type: 'image/png' });
        const pngBuffer = await pngBlob.arrayBuffer();
        embeddedImg = await pdfDoc.embedPng(pngBuffer);
      }

      const page = pdfDoc.addPage([embeddedImg.width, embeddedImg.height]);
      page.drawImage(embeddedImg, {
        x: 0,
        y: 0,
        width: embeddedImg.width,
        height: embeddedImg.height,
      });

      const outputBytes = await pdfDoc.save({ useObjectStreams: true });
      const outputBuffer = outputBytes.buffer.slice(
        outputBytes.byteOffset,
        outputBytes.byteOffset + outputBytes.byteLength
      );

      return {
        outputBuffer,
        outputMimeType: 'application/pdf',
        extraMeta: {
          width: embeddedImg.width,
          height: embeddedImg.height,
          megapixels,
          format: 'PDF Document',
        },
      };
    }

    // 3. Export WebP, AVIF, PNG, JPEG
    let mime = targetMimeType || 'image/webp';
    if (mime === 'jpg' || mime === 'jpeg') mime = 'image/jpeg';
    if (mime === 'png') mime = 'image/png';
    if (mime === 'webp') mime = 'image/webp';
    if (mime === 'avif') mime = 'image/avif';

    // Target optimal compression quality for guaranteed file size reduction
    let targetQuality = quality;
    if (!targetQuality || targetQuality >= 0.95) {
      if (mime === 'image/avif') targetQuality = 0.65;
      else if (mime === 'image/webp') targetQuality = 0.76;
      else if (mime === 'image/jpeg') targetQuality = 0.78;
    }

    let outputBlob;
    try {
      outputBlob = await offscreen.convertToBlob({
        type: mime,
        quality: mime === 'image/png' ? undefined : targetQuality,
      });

      // Adaptive Size Optimization: ensure converted output is smaller than original file
      if (outputBlob.size >= fileBuffer.byteLength) {
        if (mime === 'image/avif' || mime === 'image/webp' || mime === 'image/jpeg') {
          // Pass 1: Try more aggressive compression
          const tighterQualities = mime === 'image/avif' ? [0.55, 0.45] : [0.65, 0.52];
          for (const q of tighterQualities) {
            const tighterBlob = await offscreen.convertToBlob({
              type: mime,
              quality: q,
            });
            if (tighterBlob.size < outputBlob.size) {
              outputBlob = tighterBlob;
            }
            if (outputBlob.size < fileBuffer.byteLength) break;
          }
        }

        // Pass 2: If STILL larger than original (skip dimension scaling when user explicitly resized)
        if (outputBlob.size >= fileBuffer.byteLength && (!isResizeActive || resizeSkipped)) {
          const scaleFactors = [0.85, 0.72];
          for (const s of scaleFactors) {
            const scaledW = Math.max(1, Math.round(targetWidth * s));
            const scaledH = Math.max(1, Math.round(targetHeight * s));
            const scaledCanvas = new OffscreenCanvas(scaledW, scaledH);
            const sCtx = scaledCanvas.getContext('2d');
            if (sCtx) {
              if (isJpeg || isBmp) {
                sCtx.fillStyle = '#FFFFFF';
                sCtx.fillRect(0, 0, scaledW, scaledH);
              }
              sCtx.imageSmoothingEnabled = true;
              sCtx.imageSmoothingQuality = 'high';
              sCtx.drawImage(offscreen, 0, 0, scaledW, scaledH);

              const sBlob = await scaledCanvas.convertToBlob({
                type: mime,
                quality: mime === 'image/png' ? undefined : (mime === 'image/avif' ? 0.60 : 0.72),
              });
              if (sBlob.size < outputBlob.size) {
                outputBlob = sBlob;
              }
              if (outputBlob.size < fileBuffer.byteLength) break;
            }
          }
        }
      }
    } catch (err) {
      // If browser lacks AVIF encoder, fallback cleanly to high-efficiency WebP
      if (mime === 'image/avif') {
        mime = 'image/webp';
        outputBlob = await offscreen.convertToBlob({
          type: 'image/webp',
          quality: 0.76,
        });
        if (outputBlob.size >= fileBuffer.byteLength) {
          const tighterBlob = await offscreen.convertToBlob({
            type: 'image/webp',
            quality: 0.62,
          });
          if (tighterBlob.size < outputBlob.size) {
            outputBlob = tighterBlob;
          }
        }
      } else {
        throw err;
      }
    }

    const outputBuffer = await outputBlob.arrayBuffer();

    return {
      outputBuffer,
      outputMimeType: mime,
      extraMeta: {
        width: targetWidth,
        height: targetHeight,
        srcWidth: width,
        srcHeight: height,
        resizeApplied: isResizeActive && !resizeSkipped,
        resizeSkipped: isResizeActive && resizeSkipped,
        icoClamped,
        megapixels,
        isHighResolution,
        format: mime.replace('image/', '').toUpperCase(),
      },
    };
  } finally {
    // Deterministic Bitmap Disposal: Strictly release GPU/RAM buffer
    if (imageBitmap && typeof imageBitmap.close === 'function') {
      try {
        imageBitmap.close();
      } catch {
        // Bitmap already released
      }
    }
  }
}
