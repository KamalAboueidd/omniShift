import { memo, useState, useEffect, useMemo } from 'react';
import {
  Lock,
  Unlock,
  Download,
  RotateCcw,
  Trash2,
  ArrowRight,
  Search,
  AlertTriangle,
  Cpu,
  Check,
  Maximize2,
  Crop,
  Move,
  Info,
} from 'lucide-react';
import { cn, formatBytes, formatSizeDelta, triggerDownload } from '../lib/utils';
import { memoryManager } from '../lib/memoryManager';
import { computeTargetSize, MAX_DIMENSION } from '../utils/resizeMath';

const CANVA_PRESETS = [
  { id: 'ig-post', label: 'Instagram Post', width: 1080, height: 1080, tag: '1:1' },
  { id: 'ig-story', label: 'Instagram Story / Reel', width: 1080, height: 1920, tag: '9:16' },
  { id: 'yt-thumb', label: 'YouTube Thumbnail', width: 1280, height: 720, tag: '16:9' },
  { id: 'hd-1080', label: 'Presentation (16:9)', width: 1920, height: 1080, tag: '16:9' },
  { id: 'uhd-4k', label: '4K UHD', width: 3840, height: 2160, tag: '16:9' },
  { id: 'fb-cover', label: 'Facebook Cover', width: 820, height: 312, tag: 'Cover' },
  { id: 'x-post', label: 'X / Twitter Post', width: 1600, height: 900, tag: '16:9' },
  { id: 'li-banner', label: 'LinkedIn Banner', width: 1584, height: 396, tag: '4:1' },
  { id: 'avatar', label: 'Square Avatar', width: 512, height: 512, tag: '1:1' },
];

const PERCENT_PRESETS = [25, 50, 75, 100, 150, 200];

const OUTPUT_FORMATS = [
  { id: 'png', label: 'PNG', mime: 'image/png' },
  { id: 'jpeg', label: 'JPEG', mime: 'image/jpeg' },
  { id: 'webp', label: 'WebP', mime: 'image/webp' },
  { id: 'avif', label: 'AVIF', mime: 'image/avif' },
];

const FIT_MODES = [
  { id: 'contain', label: 'Fit', icon: Maximize2 },
  { id: 'cover', label: 'Fill', icon: Crop },
  { id: 'stretch', label: 'Stretch', icon: Move },
];

const PAD_BG_OPTIONS = [
  { id: 'transparent', label: 'Transparent' },
  { id: 'white', label: 'White' },
  { id: 'black', label: 'Black' },
  { id: 'blur', label: 'Blur' },
];

function NumericField({
  value,
  min = 1,
  max = MAX_DIMENSION,
  onCommit,
  disabled = false,
  ariaLabel,
  suffix,
}) {
  const [isFocused, setIsFocused] = useState(false);
  const [draft, setDraft] = useState('');

  const displayValue = isFocused
    ? draft
    : value != null && Number(value) >= min
    ? String(value)
    : String(min);

  const clampAndCommit = (raw) => {
    if (raw === '' || raw == null) return;
    const parsed = parseInt(raw, 10);
    if (!Number.isFinite(parsed)) return;
    const clamped = Math.min(max, Math.max(min, parsed));
    setDraft(String(clamped));
    if (clamped !== value) {
      onCommit(clamped);
    }
  };

  const handleKeyDown = (e) => {
    if (e.key === 'Enter') {
      e.preventDefault();
      clampAndCommit(draft);
      e.currentTarget.blur();
    } else if (e.key === 'ArrowUp' || e.key === 'ArrowDown') {
      e.preventDefault();
      const step = e.shiftKey ? 10 : 1;
      const base = parseInt((isFocused ? draft : String(value || min)) || String(min), 10) || min;
      const next = e.key === 'ArrowUp' ? base + step : base - step;
      const clamped = Math.min(max, Math.max(min, next));
      setDraft(String(clamped));
      onCommit(clamped);
    }
  };

  return (
    <div className="relative inline-flex items-center w-full">
      <input
        type="text"
        inputMode="numeric"
        pattern="[0-9]*"
        aria-label={ariaLabel}
        disabled={disabled}
        value={displayValue}
        onFocus={() => {
          setDraft(value != null ? String(value) : '');
          setIsFocused(true);
        }}
        onChange={(e) => {
          const digitsOnly = e.target.value.replace(/[^0-9]/g, '');
          setDraft(digitsOnly);
        }}
        onBlur={() => {
          clampAndCommit(draft);
          setIsFocused(false);
        }}
        onKeyDown={handleKeyDown}
        className={cn(
          'w-full rounded-lg border border-[var(--border-color)] bg-[var(--bg-surface-2)] px-3 py-1.5 text-xs font-mono tabular-nums text-[var(--text-primary)]',
          'focus:outline-none focus:ring-1 focus:ring-[#FF5A1F] focus:border-[#FF5A1F]',
          'disabled:opacity-50 disabled:cursor-not-allowed',
          suffix ? 'pr-8' : ''
        )}
      />
      {suffix && (
        <span className="pointer-events-none absolute right-2.5 text-[11px] font-mono text-[var(--text-muted)]">
          {suffix}
        </span>
      )}
    </div>
  );
}

export const ResizeWorkbench = memo(function ResizeWorkbench({
  fileItem,
  conversionState = 'staged',
  targetMimeType = 'image/png',
  onTargetMimeChange,
  resizeConfig,
  onResizeChange,
  onStartConversion,
  onCancelConversion,
  onClearAll,
  onChangeImage,
  onDownloadIndividual,
  isProcessing = false,
  processingProgress = 0,
}) {
  const [previewUrl, setPreviewUrl] = useState(null);
  const [srcDims, setSrcDims] = useState(null);
  const [presetQuery, setPresetQuery] = useState('');
  const [lastAppliedKey, setLastAppliedKey] = useState(null);
  const [showUnchangedHint, setShowUnchangedHint] = useState(false);

  const rawFile = fileItem?.file;
  const isCompleted = conversionState === 'completed';
  const isFailed = fileItem?.status === 'FAILED';

  // Ensure resize mode is active when inside Resize Studio
  useEffect(() => {
    if (!resizeConfig || resizeConfig.mode === 'off') {
      onResizeChange?.((prev) => ({
        ...prev,
        mode: 'custom',
        lockAspect: true,
        primaryAxis: 'width',
      }));
    }
  }, [resizeConfig, onResizeChange]);

  // Create preview URL & decode oriented dimensions
  useEffect(() => {
    if (!rawFile) {
      return;
    }

    let cancelled = false;
    const url = memoryManager.create(rawFile, 'resize-preview');
    queueMicrotask(() => {
      if (!cancelled) setPreviewUrl(url);
    });

    (async () => {
      if (typeof createImageBitmap === 'function') {
        let bmp = null;
        try {
          bmp = await createImageBitmap(rawFile, { imageOrientation: 'from-image' });
          if (!cancelled && bmp.width > 0 && bmp.height > 0) {
            setSrcDims({ width: bmp.width, height: bmp.height });
            // Seed initial W/H to the uploaded image's original dimensions
            onResizeChange?.((prev) => ({
              ...prev,
              mode: 'custom',
              lockAspect: true,
              primaryAxis: 'width',
              width: bmp.width,
              height: bmp.height,
            }));
            return;
          }
        } catch {
          // fallback below
        } finally {
          if (bmp && typeof bmp.close === 'function') {
            try { bmp.close(); } catch { /* ignore */ }
          }
        }
      }

      const img = new Image();
      img.onload = () => {
        if (!cancelled && img.naturalWidth > 0 && img.naturalHeight > 0) {
          setSrcDims({ width: img.naturalWidth, height: img.naturalHeight });
          onResizeChange?.((prev) => ({
            ...prev,
            mode: 'custom',
            lockAspect: true,
            primaryAxis: 'width',
            width: img.naturalWidth,
            height: img.naturalHeight,
          }));
        }
      };
      img.src = url;
    })();

    return () => {
      cancelled = true;
      memoryManager.revoke(url);
    };
  }, [rawFile, onResizeChange]);

  // Compute live target size
  const targetPreview = useMemo(() => {
    if (!srcDims) return null;
    const activeMode = resizeConfig?.mode === 'off' ? 'custom' : (resizeConfig?.mode || 'custom');
    const safeOptions = {
      ...resizeConfig,
      width: resizeConfig?.width >= 1 ? resizeConfig.width : srcDims.width,
      height: resizeConfig?.height >= 1 ? resizeConfig.height : srcDims.height,
    };
    try {
      const res = computeTargetSize({
        srcW: srcDims.width,
        srcH: srcDims.height,
        mode: activeMode,
        options: safeOptions,
      });
      return { ...res, error: null };
    } catch (err) {
      return { width: srcDims.width, height: srcDims.height, skipped: true, error: err.message };
    }
  }, [srcDims, resizeConfig]);

  const filteredPresets = useMemo(() => {
    const q = presetQuery.trim().toLowerCase();
    if (!q) return CANVA_PRESETS;
    return CANVA_PRESETS.filter(
      (p) =>
        p.label.toLowerCase().includes(q) ||
        `${p.width}x${p.height}`.includes(q) ||
        p.tag.toLowerCase().includes(q)
    );
  }, [presetQuery]);

  const displayPreviewSrc = isCompleted && fileItem?.downloadUrl ? fileItem.downloadUrl : previewUrl;
  const fitMode = resizeConfig?.fitMode || 'contain';
  const padBg = resizeConfig?.padBg || 'transparent';

  const aspectMismatch = useMemo(() => {
    if (!srcDims || !targetPreview) return false;
    const srcRatio = srcDims.width / srcDims.height;
    const dstRatio = targetPreview.width / targetPreview.height;
    return Math.abs(srcRatio - dstRatio) > 0.02;
  }, [srcDims, targetPreview]);

  // Compute responsive preview box aspect ratio and relative visual scale
  const previewFrameStyle = useMemo(() => {
    const w = targetPreview?.width || srcDims?.width || 16;
    const h = targetPreview?.height || srcDims?.height || 9;
    let scaleRatio = 1;
    if (srcDims?.width && srcDims?.height && targetPreview?.width && targetPreview?.height) {
      const ratioW = targetPreview.width / srcDims.width;
      const ratioH = targetPreview.height / srcDims.height;
      scaleRatio = Math.min(1, Math.max(0.22, Math.max(ratioW, ratioH)));
    }
    return {
      aspectRatio: `${w} / ${h}`,
      maxHeight: `${Math.round(300 * scaleRatio)}px`,
      maxWidth: `${Math.round(100 * scaleRatio)}%`,
    };
  }, [targetPreview, srcDims]);

  const originalBytes = fileItem?.originalBytes || rawFile?.size || 0;
  const transmutedBytes = fileItem?.blob?.size || fileItem?.telemetry?.transmutedBytes || 0;

  const currentSettingsKey = useMemo(
    () =>
      JSON.stringify({
        file: `${rawFile?.name || ''}_${rawFile?.size || 0}_${rawFile?.lastModified || 0}`,
        mode: resizeConfig?.mode || 'custom',
        width: targetPreview?.width ?? resizeConfig?.width,
        height: targetPreview?.height ?? resizeConfig?.height,
        percentage: resizeConfig?.percentage,
        lockAspect: resizeConfig?.lockAspect !== false,
        fitMode,
        padBg,
        dontEnlarge: resizeConfig?.dontEnlarge !== false,
        targetMimeType,
      }),
    [rawFile, resizeConfig, targetPreview, fitMode, padBg, targetMimeType]
  );

  const isUnchangedBlocked = Boolean(
    showUnchangedHint && isCompleted && lastAppliedKey && currentSettingsKey === lastAppliedKey
  );

  const handleActionClick = () => {
    if (isCompleted && lastAppliedKey && currentSettingsKey === lastAppliedKey) {
      setShowUnchangedHint(true);
      return;
    }
    setShowUnchangedHint(false);
    setLastAppliedKey(currentSettingsKey);
    onStartConversion?.();
  };

  return (
    <div className="w-full mt-4 space-y-4">
      {/* Top Bar */}
      <div className="flex flex-wrap items-center justify-between gap-2 px-1">
        <div className="flex items-center gap-2 min-w-0">
          <span className={cn('h-2 w-2 rounded-full bg-[#FF5A1F]', isProcessing && 'animate-pulse')} />
          <h3 className="text-sm font-semibold text-[var(--text-primary)] truncate max-w-[200px] sm:max-w-xs">
            {fileItem?.fileName || rawFile?.name || 'Resize Image'}
          </h3>
          <span className="text-xs font-mono text-[var(--text-muted)] shrink-0">
            • {formatBytes(originalBytes)}
          </span>
        </div>

        <div className="flex items-center gap-3">
          {!isProcessing && (
            <button
              type="button"
              onClick={onChangeImage}
              className="inline-flex items-center gap-1.5 text-xs font-medium text-[var(--text-muted)] hover:text-[#FF5A1F] transition-colors cursor-pointer bg-transparent border-none p-0"
            >
              <RotateCcw className="h-3.5 w-3.5" />
              <span>Change Image</span>
            </button>
          )}
          {!isProcessing && (
            <button
              type="button"
              onClick={onClearAll}
              className="inline-flex items-center gap-1 text-xs text-[var(--text-muted)] hover:text-red-500 transition-colors cursor-pointer bg-transparent border-none p-0"
            >
              <Trash2 className="h-3.5 w-3.5" />
              <span className="hidden sm:inline">Clear</span>
            </button>
          )}
        </div>
      </div>

      {/* Main Canva-Style 2-Column Studio */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-start">
        {/* Left: Live Visual Canvas Preview */}
        <div className="lg:col-span-7 rounded-xl border border-[var(--border-color)] bg-[var(--bg-surface-1)] p-4 flex flex-col items-center justify-between gap-4">
          <div className="w-full flex items-center justify-between text-[11px] font-mono tabular-nums text-[var(--text-muted)]">
            <span>
              Original:{' '}
              <strong className="text-[var(--text-primary)]">
                {srcDims ? `${srcDims.width}×${srcDims.height}` : '…'}
              </strong>
            </span>
            {targetPreview && (
              <span>
                Target:{' '}
                <strong className={targetPreview.error ? 'text-red-500' : 'text-[#FF5A1F]'}>
                  {targetPreview.width}×{targetPreview.height} px
                </strong>
                {targetPreview.skipped && !targetPreview.error && ' (No resize needed)'}
              </span>
            )}
          </div>

          {/* Clean Live Canvas Stage (no dotted card, no outer border) */}
          <div className="w-full min-h-[260px] sm:min-h-[320px] flex items-center justify-center overflow-hidden relative">
            {displayPreviewSrc ? (
              <div
                style={previewFrameStyle}
                className={cn(
                  'relative overflow-hidden rounded-lg flex items-center justify-center transition-all duration-150',
                  !isCompleted && fitMode === 'contain' && padBg === 'white' && 'bg-white',
                  !isCompleted && fitMode === 'contain' && padBg === 'black' && 'bg-black'
                )}
              >
                {!isCompleted && fitMode === 'contain' && padBg === 'blur' && aspectMismatch && (
                  <img
                    src={displayPreviewSrc}
                    alt=""
                    aria-hidden="true"
                    className="absolute inset-0 w-full h-full object-cover scale-110 blur-xl opacity-80 pointer-events-none"
                  />
                )}
                <img
                  src={displayPreviewSrc}
                  alt="Live resize preview"
                  className={cn(
                    'relative z-10 w-full h-full block',
                    isCompleted
                      ? 'object-contain'
                      : fitMode === 'cover'
                      ? 'object-cover'
                      : fitMode === 'contain'
                      ? 'object-contain'
                      : 'object-fill'
                  )}
                />
                {targetPreview && (
                  <span className="absolute z-20 bottom-1.5 right-1.5 rounded bg-black/75 px-1.5 py-0.5 text-[10px] font-mono tabular-nums text-white backdrop-blur-xs">
                    {targetPreview.width}×{targetPreview.height}
                  </span>
                )}
              </div>
            ) : (
              <span className="text-xs font-mono text-[var(--text-muted)]">Loading preview…</span>
            )}
          </div>

          {/* Error / Completed Status Footer inside Preview (no background/border) */}
          {targetPreview?.error && (
            <div className="w-full text-xs font-mono text-red-500 flex items-center gap-2">
              <AlertTriangle className="h-4 w-4 shrink-0" />
              <span>{targetPreview.error}</span>
            </div>
          )}

          {isFailed && (
            <div className="w-full text-xs font-mono text-red-500 flex items-center gap-2">
              <AlertTriangle className="h-4 w-4 shrink-0" />
              <span>{fileItem?.error || 'Resize failed'}</span>
            </div>
          )}

          {isCompleted && !isFailed && (
            <div className="w-full pt-2 border-t border-[var(--border-subtle)] flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2 text-xs font-mono text-emerald-500">
                <Check className="h-4 w-4 shrink-0" />
                <span>
                  Resized to {fileItem?.telemetry?.extraMeta?.width || targetPreview?.width}×
                  {fileItem?.telemetry?.extraMeta?.height || targetPreview?.height} •{' '}
                  {formatSizeDelta(originalBytes, transmutedBytes, false)}
                </span>
              </div>
              <button
                type="button"
                onClick={() => onDownloadIndividual?.(fileItem.id) || triggerDownload(fileItem.blob || fileItem.downloadUrl, fileItem.outputFileName)}
                className="inline-flex items-center gap-1.5 rounded-lg bg-[#FF5A1F] px-3 py-1.5 text-xs font-bold text-black hover:bg-[#ff6f3b] transition-colors cursor-pointer"
              >
                <Download className="h-3.5 w-3.5" />
                <span>Download</span>
              </button>
            </div>
          )}
        </div>

        {/* Right: Canva-style Resize Controls */}
        <div className="lg:col-span-5 rounded-xl border border-[var(--border-color)] bg-[var(--bg-surface-1)] p-4 space-y-4">
          {/* Custom Size W × H + Lock */}
          <div className="space-y-2">
            <div className="flex items-center justify-between">
              <span className="text-xs font-semibold text-[var(--text-primary)]">Custom Size</span>
              <span className="text-[11px] font-mono text-[var(--text-muted)]">px</span>
            </div>

            <div className="flex items-center gap-2">
              <div className="flex-1 space-y-1">
                <span className="text-[10px] font-mono uppercase text-[var(--text-muted)]">Width</span>
                <NumericField
                  ariaLabel="Target width in pixels"
                  value={
                    resizeConfig?.mode === 'percentage' && targetPreview
                      ? targetPreview.width
                      : (resizeConfig?.width >= 1 ? resizeConfig.width : (srcDims?.width ?? 1080))
                  }
                  min={1}
                  max={MAX_DIMENSION}
                  disabled={isProcessing}
                  onCommit={(newW) => {
                    const lock = resizeConfig?.lockAspect !== false;
                    let nextH = resizeConfig?.height ?? srcDims?.height ?? 1080;
                    if (lock && srcDims?.width && srcDims?.height) {
                      nextH = Math.max(1, Math.round((srcDims.height * newW) / srcDims.width));
                    }
                    onResizeChange({
                      ...resizeConfig,
                      mode: 'custom',
                      width: newW,
                      height: nextH,
                      primaryAxis: 'width',
                    });
                  }}
                />
              </div>

              <button
                type="button"
                disabled={isProcessing}
                aria-label="Keep aspect ratio"
                aria-pressed={resizeConfig?.lockAspect !== false}
                onClick={() => {
                  const nextLock = resizeConfig?.lockAspect === false;
                  let nextH = resizeConfig?.height;
                  if (nextLock && srcDims?.width && srcDims?.height && resizeConfig?.width) {
                    nextH = Math.max(1, Math.round((srcDims.height * resizeConfig.width) / srcDims.width));
                  }
                  onResizeChange({
                    ...resizeConfig,
                    mode: 'custom',
                    lockAspect: nextLock,
                    height: nextH,
                    primaryAxis: 'width',
                  });
                }}
                className={cn(
                  'mt-4 p-1.5 bg-transparent border-none transition-colors cursor-pointer shrink-0',
                  resizeConfig?.lockAspect !== false
                    ? 'text-[#FF5A1F]'
                    : 'text-[var(--text-muted)] hover:text-[var(--text-primary)]'
                )}
                title={resizeConfig?.lockAspect !== false ? 'Aspect ratio locked' : 'Aspect ratio unlocked'}
              >
                {resizeConfig?.lockAspect !== false ? (
                  <Lock className="h-3.5 w-3.5" />
                ) : (
                  <Unlock className="h-3.5 w-3.5" />
                )}
              </button>

              <div className="flex-1 space-y-1">
                <span className="text-[10px] font-mono uppercase text-[var(--text-muted)]">Height</span>
                <NumericField
                  ariaLabel="Target height in pixels"
                  value={
                    resizeConfig?.mode === 'percentage' && targetPreview
                      ? targetPreview.height
                      : (resizeConfig?.height >= 1 ? resizeConfig.height : (srcDims?.height ?? 1080))
                  }
                  min={1}
                  max={MAX_DIMENSION}
                  disabled={isProcessing}
                  onCommit={(newH) => {
                    const lock = resizeConfig?.lockAspect !== false;
                    let nextW = resizeConfig?.width ?? srcDims?.width ?? 1080;
                    if (lock && srcDims?.width && srcDims?.height) {
                      nextW = Math.max(1, Math.round((srcDims.width * newH) / srcDims.height));
                    }
                    onResizeChange({
                      ...resizeConfig,
                      mode: 'custom',
                      width: nextW,
                      height: newH,
                      primaryAxis: 'height',
                    });
                  }}
                />
              </div>
            </div>
          </div>

          {/* Quick Scale % */}
          <div className="space-y-1.5">
            <span className="text-[11px] font-mono text-[var(--text-muted)]">Quick Scale</span>
            <div className="flex flex-wrap gap-1.5">
              {PERCENT_PRESETS.map((pct) => {
                const active = resizeConfig?.mode === 'percentage' && resizeConfig?.percentage === pct;
                return (
                  <button
                    key={pct}
                    type="button"
                    disabled={isProcessing}
                    onClick={() => {
                      const nextW = srcDims ? Math.max(1, Math.round((srcDims.width * pct) / 100)) : resizeConfig?.width;
                      const nextH = srcDims ? Math.max(1, Math.round((srcDims.height * pct) / 100)) : resizeConfig?.height;
                      onResizeChange({
                        ...resizeConfig,
                        mode: 'percentage',
                        percentage: pct,
                        width: nextW,
                        height: nextH,
                        lockAspect: true,
                      });
                    }}
                    className={cn(
                      'px-1.5 py-0.5 text-[11px] font-mono tabular-nums bg-transparent border-none transition-colors cursor-pointer',
                      active
                        ? 'text-[#FF5A1F] font-semibold'
                        : 'text-[var(--text-muted)] hover:text-[var(--text-primary)]'
                    )}
                  >
                    {pct}%
                  </button>
                );
              })}
            </div>
          </div>

          {/* Fit Mode & Padding Background (shown when aspect ratio differs) */}
          {aspectMismatch && (
            <div className="space-y-2.5 pt-1 border-t border-[var(--border-subtle)]">
              <div className="space-y-1.5">
                <span className="text-[11px] font-mono text-[var(--text-muted)]">
                  Aspect Ratio Fit
                </span>
                <div className="flex flex-wrap items-center gap-4">
                  {FIT_MODES.map((fm) => {
                    const Icon = fm.icon;
                    const active = fitMode === fm.id;
                    return (
                      <button
                        key={fm.id}
                        type="button"
                        disabled={isProcessing}
                        onClick={() => onResizeChange({ ...resizeConfig, fitMode: fm.id })}
                        className={cn(
                          'inline-flex items-center gap-1.5 py-0.5 px-1 bg-transparent border-none text-[11px] font-mono whitespace-nowrap transition-colors cursor-pointer',
                          active
                            ? 'text-[#FF5A1F] font-semibold'
                            : 'text-[var(--text-muted)] hover:text-[var(--text-primary)]'
                        )}
                      >
                        <Icon className="h-3 w-3 shrink-0" />
                        <span>{fm.label}</span>
                      </button>
                    );
                  })}
                </div>
              </div>

              {fitMode === 'contain' && (
                <div className="space-y-1.5">
                  <span className="text-[11px] font-mono text-[var(--text-muted)]">
                    Padding Background
                  </span>
                  <div className="flex flex-wrap items-center gap-2">
                    {PAD_BG_OPTIONS.map((bg) => {
                      const active = padBg === bg.id;
                      return (
                        <button
                          key={bg.id}
                          type="button"
                          disabled={isProcessing}
                          onClick={() => onResizeChange({ ...resizeConfig, padBg: bg.id })}
                          className={cn(
                            'px-1.5 py-0.5 text-[11px] font-mono bg-transparent border-none transition-colors cursor-pointer',
                            active
                              ? 'text-[#FF5A1F] font-semibold'
                              : 'text-[var(--text-muted)] hover:text-[var(--text-primary)]'
                          )}
                        >
                          {bg.label}
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}
            </div>
          )}

          {/* Canva Presets */}
          <div className="space-y-2 pt-2 border-t border-[var(--border-subtle)]">
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-semibold text-[var(--text-primary)]">Presets</span>
              <div className="relative flex-1 max-w-[160px]">
                <Search className="h-3 w-3 text-[var(--text-muted)] absolute left-2 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  type="text"
                  value={presetQuery}
                  onChange={(e) => setPresetQuery(e.target.value)}
                  placeholder="Search sizes..."
                  aria-label="Search resize presets"
                  className="w-full rounded-md border border-[var(--border-subtle)] bg-[var(--bg-surface-2)] pl-6 pr-2 py-1 text-[11px] font-mono text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:outline-none focus:ring-1 focus:ring-[#FF5A1F]"
                />
              </div>
            </div>

            <div className="max-h-36 overflow-y-auto space-y-1 pr-1">
              {filteredPresets.map((preset) => {
                const isSelected =
                  resizeConfig?.mode === 'custom' &&
                  resizeConfig?.width === preset.width &&
                  resizeConfig?.height === preset.height;
                return (
                  <button
                    key={preset.id}
                    type="button"
                    disabled={isProcessing}
                    onClick={() =>
                      onResizeChange({
                        ...resizeConfig,
                        mode: 'custom',
                        width: preset.width,
                        height: preset.height,
                        lockAspect: false,
                        fitMode: resizeConfig?.fitMode || 'contain',
                        dontEnlarge: false,
                      })
                    }
                    className={cn(
                      'w-full flex items-center justify-between px-2.5 py-1.5 rounded-md border text-left transition-colors cursor-pointer',
                      isSelected
                        ? 'border-[#FF5A1F] bg-[#FF5A1F]/10 text-[#FF5A1F]'
                        : 'border-[var(--border-subtle)] bg-[var(--bg-surface-2)] text-[var(--text-primary)] hover:border-[var(--border-color)]'
                    )}
                  >
                    <span className="text-xs font-medium truncate">{preset.label}</span>
                    <span className="text-[11px] font-mono tabular-nums text-[var(--text-muted)] shrink-0 ml-2">
                      {preset.width}×{preset.height}
                    </span>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Don't enlarge + Output Format */}
          <div className="space-y-2.5 pt-2 border-t border-[var(--border-subtle)]">
            <label className="inline-flex items-center gap-2 text-xs text-[var(--text-muted)] hover:text-[var(--text-primary)] cursor-pointer select-none">
              <input
                type="checkbox"
                disabled={isProcessing}
                checked={resizeConfig?.dontEnlarge !== false}
                onChange={(e) =>
                  onResizeChange({ ...resizeConfig, dontEnlarge: e.target.checked })
                }
                className="h-3.5 w-3.5 rounded border-[var(--border-color)] bg-[var(--bg-surface-2)] text-[#FF5A1F] accent-[#FF5A1F] cursor-pointer"
              />
              <span className="text-[11px] font-mono">Don&apos;t enlarge smaller images</span>
            </label>

            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-medium text-[var(--text-primary)]">Format:</span>
              <div className="inline-flex rounded-md bg-[var(--bg-surface-2)] p-0.5 border border-[var(--border-subtle)]">
                {OUTPUT_FORMATS.map((fmt) => {
                  const active = targetMimeType === fmt.mime;
                  return (
                    <button
                      key={fmt.id}
                      type="button"
                      disabled={isProcessing}
                      onClick={() => onTargetMimeChange?.(fmt.mime)}
                      className={cn(
                        'px-2.5 py-1 text-[11px] font-mono rounded transition-colors cursor-pointer',
                        active
                          ? 'bg-[#FF5A1F] text-black font-semibold'
                          : 'text-[var(--text-muted)] hover:text-[#FF5A1F]'
                      )}
                    >
                      {fmt.label}
                    </button>
                  );
                })}
              </div>
            </div>
          </div>

          {/* Action Button / Progress */}
          {isProcessing ? (
            <div className="space-y-2 pt-1">
              <div className="flex items-center justify-between text-xs font-mono">
                <span className="flex items-center gap-1.5 text-[#FF5A1F]">
                  <Cpu className="h-3.5 w-3.5 animate-spin" />
                  <span>Resizing… {processingProgress}%</span>
                </span>
                <button
                  type="button"
                  onClick={onCancelConversion}
                  className="text-[11px] text-[var(--text-muted)] hover:text-red-400 cursor-pointer"
                >
                  Cancel
                </button>
              </div>
              <div className="h-1.5 w-full overflow-hidden rounded-full bg-[var(--bg-surface-2)]">
                <div
                  className="h-full bg-[#FF5A1F] transition-all duration-200 rounded-full"
                  style={{ width: `${processingProgress}%` }}
                />
              </div>
            </div>
          ) : (
            <div className="space-y-2">
              <button
                type="button"
                disabled={Boolean(targetPreview?.error)}
                onClick={handleActionClick}
                className="w-full h-10 rounded-lg bg-[#FF5A1F] text-xs sm:text-sm font-semibold text-black hover:bg-[#ff6f3b] transition-colors cursor-pointer shadow-xs inline-flex items-center justify-center gap-2 disabled:opacity-50 disabled:cursor-not-allowed"
              >
                <span>{isCompleted ? 'Resize Again' : 'Resize Image'}</span>
                <ArrowRight className="h-4 w-4" />
              </button>
              {isUnchangedBlocked && (
                <p className="text-[11px] font-mono text-[var(--text-muted)] flex items-center gap-1.5 px-0.5">
                  <Info className="h-3.5 w-3.5 text-[#FF5A1F] shrink-0" />
                  <span>Same settings — change dimensions, fit, or format to resize again.</span>
                </p>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
});
