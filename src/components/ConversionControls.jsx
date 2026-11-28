import { memo, useMemo, useEffect, useState } from 'react';
import { Combine, Lock, Unlock, AlertTriangle } from 'lucide-react';
import { cn } from '../lib/utils';
import { useLanguage } from '../context/LanguageContext';
import { MAX_DIMENSION } from '../utils/resizeMath';

const RESIZE_MODES = [
  { id: 'off', label: 'Off' },
  { id: 'percentage', label: 'Percentage' },
  { id: 'custom', label: 'Custom' },
  { id: 'fit', label: 'Fit within' },
];

const PERCENTAGE_PRESETS = [25, 50, 75, 150, 200];
const FIT_PRESETS = [3840, 2560, 1920, 1280, 1080, 800, 512];

function NumericField({
  value,
  min = 1,
  max = MAX_DIMENSION,
  onCommit,
  disabled = false,
  ariaLabel,
  suffix,
  className,
}) {
  const [isFocused, setIsFocused] = useState(false);
  const [draft, setDraft] = useState('');

  const displayValue = isFocused ? draft : (value != null ? String(value) : '');

  const clampAndCommit = (raw) => {
    if (raw === '' || raw == null) {
      return;
    }
    const parsed = parseInt(raw, 10);
    if (!Number.isFinite(parsed)) {
      return;
    }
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
    <div className={cn('relative inline-flex items-center', className)}>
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
          'w-20 rounded-md border border-[var(--border-color)] bg-[var(--bg-surface-2)] px-2.5 py-1 text-xs font-mono tabular-nums text-[var(--text-primary)]',
          'focus:outline-none focus:ring-1 focus:ring-[#FF5A1F] focus:border-[#FF5A1F]',
          'disabled:opacity-50 disabled:cursor-not-allowed',
          suffix ? 'pr-7' : ''
        )}
      />
      {suffix && (
        <span className="pointer-events-none absolute right-2 text-[11px] font-mono text-[var(--text-muted)]">
          {suffix}
        </span>
      )}
    </div>
  );
}

const ALL_IMAGE_FORMATS = [
  { id: 'webp', label: 'WebP', mime: 'image/webp', ext: ['webp'] },
  { id: 'avif', label: 'AVIF', mime: 'image/avif', ext: ['avif'] },
  { id: 'png', label: 'PNG', mime: 'image/png', ext: ['png'] },
  { id: 'jpeg', label: 'JPEG', mime: 'image/jpeg', ext: ['jpg', 'jpeg'] },
  { id: 'pdf', label: 'PDF Document', mime: 'application/pdf', ext: ['pdf'] },
  { id: 'bmp', label: 'BMP', mime: 'image/bmp', ext: ['bmp'] },
  { id: 'ico', label: 'ICO', mime: 'image/x-icon', ext: ['ico'] },
];

const ALL_PDF_FORMATS = [
  { id: 'docx', label: 'Word (.docx)', mime: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document', ext: ['docx'] },
  { id: 'txt', label: 'Plain Text (.txt)', mime: 'text/plain', ext: ['txt'] },
  { id: 'png_pages', label: 'Pages as PNG', mime: 'image/png', ext: ['png'] },
];

const ALL_COMBINE_FORMATS = [
  { id: 'pdf', label: 'Single PDF Document (.pdf)', mime: 'application/pdf', ext: ['pdf'] },
];

const ALL_SVG_FORMATS = [
  { id: 'png', label: 'High-Res PNG', mime: 'image/png' },
  { id: 'webp', label: 'WebP', mime: 'image/webp' },
  { id: 'jpeg', label: 'JPEG', mime: 'image/jpeg' },
];

export const ConversionControls = memo(function ConversionControls({
  activeFileType = 'image',
  targetMimeType,
  onTargetMimeChange,
  resizeConfig,
  onResizeChange,
  firstImageDimensions = null,
  disabled = false,
  files = [],
}) {
  const { t } = useLanguage();

  const isCombine = activeFileType === 'combine';
  const isSvg = activeFileType === 'svg';
  const isPdf = activeFileType === 'pdf' || activeFileType === 'multiple-pdf';

  // Check if multiple PDF files are in combine mode
  const areAllPdfs = useMemo(() => {
    return files.length > 0 && files.every((f) => {
      const name = (f.name || f.fileName || '').toLowerCase();
      const type = (f.type || f.file?.type || '').toLowerCase();
      return name.endsWith('.pdf') || type === 'application/pdf';
    });
  }, [files]);

  // Check if all files are images
  const areAllImages = useMemo(() => {
    return files.length > 0 && files.every((f) => {
      const name = (f.name || f.fileName || '').toLowerCase();
      const type = (f.type || f.file?.type || '').toLowerCase();
      return type.startsWith('image/') || /\.(png|jpe?g|webp|avif|heic|bmp|svg)$/i.test(name);
    });
  }, [files]);

  // Extract source file extension and MIME for intelligent exclusion
  const sourceExt = useMemo(() => {
    const f = files[0];
    if (!f) return '';
    const name = (f.name || f.fileName || '').toLowerCase();
    const parts = name.split('.');
    return parts.length > 1 ? parts.pop() : '';
  }, [files]);

  const sourceMime = useMemo(() => {
    const f = files[0];
    return (f?.file?.type || f?.type || '').toLowerCase();
  }, [files]);

  // Dynamically determine available target formats
  const currentFormats = useMemo(() => {
    if (isCombine) {
      return ALL_COMBINE_FORMATS;
    }

    if (isPdf) {
      if (areAllPdfs && files.length >= 2) {
        return [
          { id: 'merge_pdf', label: t('mergePdfsFormat') || 'Merge into 1 PDF (.pdf)', mime: 'application/pdf', ext: ['pdf'] },
          ...ALL_PDF_FORMATS,
        ];
      }
      return ALL_PDF_FORMATS;
    }

    if (isSvg) {
      return ALL_SVG_FORMATS;
    }

    // Default: Image formats filtering (exclude current source format unless PDF)
    return ALL_IMAGE_FORMATS.filter((fmt) => {
      if (fmt.id === 'pdf') return true; // Always allow exporting images to PDF
      if (sourceExt && fmt.ext.includes(sourceExt)) return false;
      if (sourceMime && fmt.mime === sourceMime) return false;
      return true;
    });
  }, [isCombine, isPdf, isSvg, sourceExt, sourceMime, areAllPdfs, files.length, t]);

  // Automatically adjust target format if current selection is excluded or invalid
  useEffect(() => {
    if (currentFormats.length > 0) {
      const isCurrentValid = currentFormats.some((fmt) => fmt.mime === targetMimeType);
      if (!isCurrentValid) {
        onTargetMimeChange(currentFormats[0].mime);
      }
    }
  }, [currentFormats, targetMimeType, onTargetMimeChange]);

  return (
    <div className="w-full mt-4 pt-3.5 border-t border-[var(--border-subtle)] select-none transition-colors">
      {isCombine ? (
        /* Dedicated Combine Mode Controls Bar */
        <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <Combine className="h-4 w-4 text-[#FF5A1F] shrink-0" strokeWidth={1.5} />
            <span className="text-xs font-mono text-[var(--text-primary)]">
              {areAllPdfs
                ? t('pdfMergeQueued', { count: files.length })
                : areAllImages
                ? t('combineImagesQueued', { count: files.length })
                : t('combineMixedQueued', { count: files.length })}
            </span>
          </div>

          <div className="flex items-center gap-2.5">
            <span className="text-[11px] font-mono text-[var(--text-muted)]">
              {t('targetLabel')}
            </span>
            <div className="inline-flex items-center rounded-md bg-[var(--bg-surface-2)] p-0.5 border border-[var(--border-subtle)]">
              <span className="px-3 py-1 text-xs font-mono font-semibold rounded bg-[#FF5A1F] text-black shadow-xs">
                Unified PDF (.pdf)
              </span>
            </div>
          </div>
        </div>
      ) : (
        /* Standard Conversion Controls */
        <div className="flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-3">
          <div className="flex items-center gap-2.5 max-w-full">
            <div className="flex items-center text-xs text-[var(--text-muted)] shrink-0">
              <span className="text-xs font-medium text-[var(--text-primary)]">
                {isPdf ? t('formatLabel') : isSvg ? t('modeLabel') : t('targetLabel')}
              </span>
            </div>

            <div className="inline-flex max-w-full overflow-x-auto no-scrollbar rounded-md bg-[var(--bg-surface-2)] p-0.5 border border-[var(--border-subtle)]">
              {currentFormats.map((fmt) => {
                const active = fmt.mime === targetMimeType;
                return (
                  <button
                    key={fmt.id}
                    type="button"
                    disabled={disabled}
                    onClick={() => onTargetMimeChange(fmt.mime)}
                    className={cn(
                      'whitespace-nowrap px-3 py-1 text-xs font-mono font-medium rounded transition-colors cursor-pointer',
                      active
                        ? 'bg-[#FF5A1F] text-black font-semibold shadow-xs'
                        : 'text-[var(--text-muted)] hover:text-[#FF5A1F] bg-transparent',
                      disabled && 'opacity-50 cursor-not-allowed'
                    )}
                  >
                    {fmt.label}
                  </button>
                );
              })}
            </div>
          </div>

          <span className="font-mono text-[11px] text-[var(--text-muted)] opacity-70">
            {isPdf
              ? (files.length > 1 ? t('batchPdfTransmute') : t('pdfOptimizedStream'))
              : isSvg
              ? t('vectorMinification')
              : t('bitExactLossless')}
          </span>
        </div>
      )}

      {/* Optional Resize Controls (Images mode only) */}
      {!isCombine && !isPdf && resizeConfig && onResizeChange && (
        <div className="mt-3.5 pt-3.5 border-t border-[var(--border-subtle)] space-y-3">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
            <div className="flex items-center gap-2.5 flex-wrap">
              <span className="text-xs font-medium text-[var(--text-primary)] shrink-0">
                Resize:
              </span>
              <div
                role="group"
                aria-label="Resize mode"
                className="inline-flex items-center rounded-md bg-[var(--bg-surface-2)] p-0.5 border border-[var(--border-subtle)] overflow-x-auto no-scrollbar max-w-full"
              >
                {RESIZE_MODES.map((rm) => {
                  const active = (resizeConfig.mode || 'off') === rm.id;
                  return (
                    <button
                      key={rm.id}
                      type="button"
                      disabled={disabled}
                      aria-pressed={active}
                      onClick={() => onResizeChange({ ...resizeConfig, mode: rm.id })}
                      className={cn(
                        'whitespace-nowrap px-2.5 py-1 text-xs font-mono font-medium rounded transition-colors cursor-pointer',
                        active
                          ? 'bg-[#FF5A1F] text-black font-semibold shadow-xs'
                          : 'text-[var(--text-muted)] hover:text-[#FF5A1F] bg-transparent',
                        disabled && 'opacity-50 cursor-not-allowed'
                      )}
                    >
                      {rm.label}
                    </button>
                  );
                })}
              </div>
            </div>

            {resizeConfig.mode !== 'off' && (
              <label className="inline-flex items-center gap-1.5 text-xs text-[var(--text-muted)] hover:text-[var(--text-primary)] transition-colors cursor-pointer select-none">
                <input
                  type="checkbox"
                  disabled={disabled}
                  checked={resizeConfig.dontEnlarge !== false}
                  onChange={(e) =>
                    onResizeChange({ ...resizeConfig, dontEnlarge: e.target.checked })
                  }
                  className="h-3.5 w-3.5 rounded border-[var(--border-color)] bg-[var(--bg-surface-2)] text-[#FF5A1F] accent-[#FF5A1F] cursor-pointer"
                />
                <span className="text-[11px] font-mono">
                  Don&apos;t enlarge smaller images
                </span>
              </label>
            )}
          </div>

          {/* Mode-specific inputs */}
          {resizeConfig.mode === 'percentage' && (
            <div className="flex flex-wrap items-center gap-2">
              <NumericField
                ariaLabel="Resize percentage"
                value={resizeConfig.percentage ?? 50}
                min={1}
                max={400}
                suffix="%"
                disabled={disabled}
                onCommit={(val) => onResizeChange({ ...resizeConfig, percentage: val })}
              />
              <div className="inline-flex flex-wrap items-center gap-1">
                {PERCENTAGE_PRESETS.map((pct) => {
                  const active = resizeConfig.percentage === pct;
                  return (
                    <button
                      key={pct}
                      type="button"
                      disabled={disabled}
                      onClick={() => onResizeChange({ ...resizeConfig, percentage: pct })}
                      className={cn(
                        'px-2 py-1 text-[11px] font-mono tabular-nums rounded border transition-colors cursor-pointer',
                        active
                          ? 'border-[#FF5A1F] bg-[#FF5A1F]/15 text-[#FF5A1F] font-semibold'
                          : 'border-[var(--border-subtle)] bg-[var(--bg-surface-2)] text-[var(--text-muted)] hover:text-[var(--text-primary)]'
                      )}
                    >
                      {pct}%
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          {resizeConfig.mode === 'custom' && (
            <div className="space-y-2">
              <div className="flex flex-wrap items-center gap-2">
                <div className="flex items-center gap-1.5">
                  <span className="text-[11px] font-mono text-[var(--text-muted)]">W</span>
                  <NumericField
                    ariaLabel="Target width in pixels"
                    value={resizeConfig.width ?? 1920}
                    min={1}
                    max={MAX_DIMENSION}
                    suffix="px"
                    disabled={disabled}
                    onCommit={(newW) => {
                      const lock = resizeConfig.lockAspect !== false;
                      let nextH = resizeConfig.height;
                      if (lock && firstImageDimensions?.width && firstImageDimensions?.height) {
                        nextH = Math.max(
                          1,
                          Math.round((firstImageDimensions.height * newW) / firstImageDimensions.width)
                        );
                      }
                      onResizeChange({
                        ...resizeConfig,
                        width: newW,
                        height: nextH,
                        primaryAxis: 'width',
                      });
                    }}
                  />
                </div>

                <button
                  type="button"
                  disabled={disabled}
                  aria-label="Keep aspect ratio"
                  aria-pressed={resizeConfig.lockAspect !== false}
                  title={resizeConfig.lockAspect !== false ? 'Aspect ratio locked' : 'Aspect ratio unlocked'}
                  onClick={() => {
                    const nextLock = resizeConfig.lockAspect === false;
                    let nextH = resizeConfig.height;
                    if (nextLock && firstImageDimensions?.width && firstImageDimensions?.height && resizeConfig.width) {
                      nextH = Math.max(
                        1,
                        Math.round((firstImageDimensions.height * resizeConfig.width) / firstImageDimensions.width)
                      );
                    }
                    onResizeChange({
                      ...resizeConfig,
                      lockAspect: nextLock,
                      height: nextH,
                      primaryAxis: 'width',
                    });
                  }}
                  className={cn(
                    'inline-flex items-center gap-1 px-2 py-1 rounded-md border text-[11px] font-mono transition-colors cursor-pointer',
                    resizeConfig.lockAspect !== false
                      ? 'border-[#FF5A1F]/40 bg-[#FF5A1F]/10 text-[#FF5A1F]'
                      : 'border-[var(--border-subtle)] bg-[var(--bg-surface-2)] text-[var(--text-muted)] hover:text-[var(--text-primary)]'
                  )}
                >
                  {resizeConfig.lockAspect !== false ? (
                    <Lock className="h-3.5 w-3.5" />
                  ) : (
                    <Unlock className="h-3.5 w-3.5" />
                  )}
                  <span className="hidden sm:inline">
                    {resizeConfig.lockAspect !== false ? 'Locked' : 'Unlocked'}
                  </span>
                </button>

                <div className="flex items-center gap-1.5">
                  <span className="text-[11px] font-mono text-[var(--text-muted)]">H</span>
                  <NumericField
                    ariaLabel="Target height in pixels"
                    value={resizeConfig.height ?? 1080}
                    min={1}
                    max={MAX_DIMENSION}
                    suffix="px"
                    disabled={disabled}
                    onCommit={(newH) => {
                      const lock = resizeConfig.lockAspect !== false;
                      let nextW = resizeConfig.width;
                      if (lock && firstImageDimensions?.width && firstImageDimensions?.height) {
                        nextW = Math.max(
                          1,
                          Math.round((firstImageDimensions.width * newH) / firstImageDimensions.height)
                        );
                      }
                      onResizeChange({
                        ...resizeConfig,
                        width: nextW,
                        height: newH,
                        primaryAxis: 'height',
                      });
                    }}
                  />
                </div>
              </div>

              {resizeConfig.lockAspect === false && (
                <p className="text-[11px] font-mono text-amber-500 flex items-center gap-1.5">
                  <AlertTriangle className="h-3.5 w-3.5 shrink-0" />
                  <span>Aspect ratio lock is off — images will be stretched to exact W×H.</span>
                </p>
              )}
            </div>
          )}

          {resizeConfig.mode === 'fit' && (
            <div className="flex flex-wrap items-center gap-1.5">
              {FIT_PRESETS.map((preset) => {
                const active = resizeConfig.maxDimension === preset;
                return (
                  <button
                    key={preset}
                    type="button"
                    disabled={disabled}
                    onClick={() => onResizeChange({ ...resizeConfig, maxDimension: preset })}
                    className={cn(
                      'px-2 py-1 text-[11px] font-mono tabular-nums rounded border transition-colors cursor-pointer',
                      active
                        ? 'border-[#FF5A1F] bg-[#FF5A1F]/15 text-[#FF5A1F] font-semibold'
                        : 'border-[var(--border-subtle)] bg-[var(--bg-surface-2)] text-[var(--text-muted)] hover:text-[var(--text-primary)]'
                    )}
                  >
                    {preset}px
                  </button>
                );
              })}
              <NumericField
                ariaLabel="Custom max dimension in pixels"
                value={resizeConfig.maxDimension ?? 1920}
                min={1}
                max={MAX_DIMENSION}
                suffix="px"
                disabled={disabled}
                onCommit={(val) => onResizeChange({ ...resizeConfig, maxDimension: val })}
              />
            </div>
          )}
        </div>
      )}
    </div>
  );
});
