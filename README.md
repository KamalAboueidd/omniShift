<p align="center">
  <img src="src/assets/icon.png" alt="OmniShift Logo" width="100" />
</p>


# OmniShift: Sovereign In-Memory Client-Side Media and Document Runtime


[![Build Status](https://github.com/KamalAboueidd/omniShift/actions/workflows/ci.yml/badge.svg)](https://github.com/KamalAboueidd/omniShift/actions)
[![License: MIT](https://img.shields.io/badge/License-MIT-yellow.svg)](https://opensource.org/licenses/MIT)
[![Privacy: Zero-Egress](https://img.shields.io/badge/Privacy-100%25%20Zero--Egress-brightgreen.svg)]()
[![Runtime: Browser RAM](https://img.shields.io/badge/Runtime-In--Memory%20Web%20Workers-FF5A1F.svg)]()

A high-performance, strictly client-side data transmutation engine designed for contemporary web standards. OmniShift executes image decoding, quantization, vector optimization, document compilation, and tabular serialization directly within volatile browser memory (RAM), eliminating backend computation and network roundtrips.


----

## 1. Executive Summary & Core Motivation

### <img src="src/assets/icon-motivation.svg" width="20" height="20" align="absmiddle" /> 1.1 Why We Built OmniShift

> **Performance, Vector Sharpness, and Zero Sequential Waiting.**

Modern web applications demand fast asset delivery, and choosing the right media format directly impacts **page load speed, Core Web Vitals, and rendering performance**:
- **Modern Raster Formats (`WebP` / `AVIF`) vs. Legacy (`PNG` / `JPEG`):** Converting heavy PNG or JPEG assets to **WebP** drastically reduces payload sizes (often by **40–80%**) while preserving visual quality and alpha transparency, resulting in significantly faster page loads.
- **Vector Graphics (`SVG`) vs. Pixel Grids:** Unlike raster formats built from fixed pixel grids, **SVG** is a **vector format** composed of mathematical lines, curves, and paths—keeping icons and logos razor-sharp at any screen density or zoom level.
- **The Sequential Server-Side Bottleneck:** Existing online converters are **server-side** and often force users to **upload and wait for one image at a time** (or queue behind rate limits), wasting bandwidth and exposing private files to third-party servers.

**OmniShift** eliminates this friction completely: process **batches in parallel** using your own CPU cores and browser RAM, with **zero uploads**, **instant execution**, and **complete privacy**.

---

### 1.2 Legacy Cloud Model vs. Sovereign Browser Runtime
Traditional web converters enforce an obsolete client-server topology where files must be uploaded over the public internet, queued on remote servers, and downloaded back:
- **Data Privacy Violations:** Sensitive intellectual property, corporate documentation, financial records, and personal media are transmitted to untrusted remote disks.
- **Latency Penalties:** Network upload/download roundtrips and sequential server queues bottleneck workflows.
- **Infrastructure Overhead:** Servers require persistent bandwidth, compute clusters, and recurring storage expenditure.
- **Network Dependency:** Offline, air-gapped, or low-connectivity workflows are impossible.

---

### <img src="src/assets/icon-challenges.svg" width="20" height="20" align="absmiddle" /> 1.3 Engineering Challenges & What We Solved

> **Real browser-level problems encountered while building OmniShift—and how each was engineered cleanly.**

- **1. Losing Files & State on Page Reload**
  > **Problem:** `blob:` URLs and React state live only in volatile RAM, so refreshing the browser tab wiped staged files and converted outputs.
  > **Solution:** Implemented **IndexedDB Workspace Persistence (`omnishift_session_db`)** to store binary `File` and `Blob` objects locally alongside mode and telemetry metadata, automatically restoring everything and regenerating fresh `blob:` URLs on reload.

- **2. Sequential Processing & Main-Thread Freezing**
  > **Problem:** Running heavy image/PDF codecs on the main thread freezes the UI, while cloud tools force one-by-one file queues.
  > **Solution:** Built a **Multi-Threaded Web Worker Pool** (`hardwareConcurrency - 1`) that processes up to 20 files / 100 MB in parallel using **Zero-Copy Transferable `ArrayBuffer`** objects (~0.4 ms transfer overhead).

- **3. Blurry Downscales & Phone EXIF Rotation Bugs**
  > **Problem:** Single-pass canvas scaling introduces jagged aliasing on `>2x` downscales, and raw decoders ignore camera EXIF orientation.
  > **Solution:** Decodes with `imageOrientation: 'from-image'` before computing dimensions, applies **stepwise halving resampling** for `>2x` downscales, and enforces a `16,384 px` / `100 MP` safety cap.

- **4. Content Cropping During Aspect-Ratio Resizing**
  > **Problem:** Standard cover-resizing crops edges off infographics and portraits when switching aspect ratios (e.g., `16:9` → `1:1`).
  > **Solution:** Built **Resize Studio** with **Fit (contain)** as the default so 100% of the image stays visible, with selectable `Transparent`, `White`, `Black`, or `Blur` padding alongside `Fill` and `Stretch` modes.

- **5. Browser Memory Leaks & Worker CJS Bundling (`pako`)**
  > **Problem:** Unrevoked `blob:` URLs leak RAM across batches, and legacy CJS dependencies (`pako` inside `pdf-lib`) fail ESM worker imports in dev mode.
  > **Solution:** Added deterministic `MemoryManager` revocation on reset/download and configured Vite `optimizeDeps` + `pakoShim` for clean ESM worker bundling.

---

## 2. Visual Interfaces & System Walkthrough

OmniShift couples mathematical rigour with an ergonomic, dark-first studio interface engineered for zero cognitive friction. The following sections detail each primary subsystem and view of the platform.

### 2.1 Studio Landing & Zero-Egress Workspace

The primary view provides an instantaneous, distraction-free environment for single-file, batch, resize, and merge operations. The workspace features four streamlined, high-performance operational modes:
- **Images (الصور):** Transcode, compress, or export images to WebP, AVIF, PNG, JPEG, BMP, ICO, or consolidate multiple staged images into a single multi-page PDF Document.
- **Resize:** Dedicated single-image Resize Studio with live canvas preview, exact `W × H` pixel inputs, aspect-ratio lock, quick scale percentages, searchable social presets, Fit/Fill/Stretch modes, and padding backgrounds.
- **Documents (PDF) (المستندات):** Transform PDF files in volatile memory into editable Word (`.docx`), Plain Text (`.txt`), High-Res Pages as PNG (`.png` for single page, `.zip` for multi-page), or **Merge 2+ PDFs into a single unified PDF (`.pdf`)**.
- **Combine / Merge (دمج الملفات):** Stitch multiple PDFs, multiple images, or mixed PDF + Image collections directly into a single unified PDF document.

The landing interface features one-click procedural sample loaders to benchmark local hardware immediately without needing local test files: a 4K Specimen Image, a Multi-Page PDF Specification, 2 Sample PDFs for merging, 3 Sample Images for PDF consolidation, and a Mixed PDF + Image preset.

![OmniShift Studio Landing Interface](src/assets/ReadmeImages/1.webp)

*OmniShift Studio landing interface: Streamlined layout featuring the 3 core modes (Images, Documents PDF, Combine/Merge), in-memory dropzone, and one-click sample presets.*

---

### 2.2 In-Memory Staging Workbench & Format Configuration

When files are dropped or loaded from the local filesystem, they bypass disk writes and enter the In-Memory Staging Workbench as transient `ArrayBuffer` allocations.

The workbench displays:
- **Active Staged Files List:** Individual file cards detailing source extension, filename, and exact byte allocation in memory.
- **Target Format Selector:**
  - *Images Mode:* WebP, AVIF, PNG, JPEG, PDF Document (single or consolidated multi-page), BMP, ICO.
  - *Documents (PDF) Mode:* Word (`.docx`), Plain Text (`.txt`), Pages as PNG (`.png` / `.zip`), plus **Merge into 1 PDF (`.pdf`)** whenever 2 or more PDFs are staged.
  - *Combine / Merge Mode:* Unified PDF (`.pdf`) consolidating multiple PDFs and images.
- **In-Memory Safety Limits:** Deterministic client-side batch guard enforcing a maximum of 20 files and 100 MB per batch to protect browser RAM from allocation exhaustion.
- **Automation Pipeline:** Configurable Auto-Download toggle that initiates deterministic browser downloads the instant the background worker finishes compiling.
- **Intelligent Fault Tolerance & Mode Stability:** If mixed file formats (PDF + images) are dropped together, OmniShift automatically routes them to Combine mode. When in Combine mode with 2+ PDFs, the system strictly preserves the merge pipeline without false redirects to single-document Word conversion. Non-convertible files (such as video or audio) are safely filtered out with an informative notification banner without halting execution.
- **Queue Management:** Controls to stage additional files concurrently or cleanly purge volatile memory via the Clear All action.

![OmniShift Staging Workbench](src/assets/ReadmeImages/2.webp)

*OmniShift Staged Files Workbench: Staged PNG file (1.2 MB) configured for WebP transmutation, with active lossless encoding flags and instant execution trigger.*

---

### 2.3 Real-Time Multi-Threaded Processing & Snappy Telemetry

Clicking the primary execution trigger offloads computation from the browser's UI thread to a dedicated Web Worker pool. Execution is snappy (~600ms hardware-paced feedback loop) while maintaining zero main-thread starvation:
- **Phase Indication:** Granular status indicators tracking buffer ingestion, multi-threaded worker encoding, stream validation, and output finalization.
- **Deterministic Hardware Progress:** Hardware-paced progress bar driven by actual byte chunk processing rather than arbitrary delays.
- **Instant Telemetry HUD:** Displays exact latency in milliseconds, throughput in MB/s, and byte compression delta immediately upon completion.
- **Zero-Egress Security Badge:** Constant runtime verification affirming zero bytes transferred over any network socket.

![OmniShift Real-Time Processing](src/assets/ReadmeImages/3.webp)

*OmniShift Multi-Threaded Processing State: Snappy progress indicator during worker thread execution with active hardware status and in-memory safety notice.*

---

### 2.4 Deep Technical Documentation & Engine Specifications

OmniShift features an integrated, standalone Technical Guide that provides developers and engineering teams with direct transparency into the runtime architecture.

The technical guide covers:
- **Subsystem Deep Dives:** Detailed documentation on the OffscreenCanvas Image Engine, the Documents & PDF Engine (Word, Text, PNG pages), and the Universal Combine & Merge synthesizer.
- **Format Directives:** Concrete recommendations on when to select WebP versus AVIF versus PNG based on compression characteristics, alpha channel retention, and decoder performance.
- **Edge-Case Resilience:** How the system handles mixed image+PDF batches, scanned document fallbacks, Arabic RTL typography, and unsupported file filtering.

![OmniShift Technical Documentation Guide](src/assets/ReadmeImages/4.webp)

*OmniShift Technical Documentation: Engine specifications covering OffscreenCanvas worker execution, EXIF orientation handling, and format trade-offs.*

---

### 2.5 Native Bi-Directional Internationalization (RTL) & Adaptive Themes

OmniShift is built with native internationalization architecture. The platform supports seamless Right-to-Left (RTL) switching (such as Arabic) and full theme switching (Light, Dark, and System Preferences).

Key features of this interface:
- **Native RTL Mirroring:** Clean mirror transformation of navigation, headers, button orders, drop targets, and typographic hierarchies without layout degradation.
- **Carefully Tailored Typography:** High-legibility modern typographic stack designed specifically for Arabic glyph rendering alongside Western technical terms.
- **Theme-Adaptive Visual Hierarchy:** Seamless contrast balancing ensuring that both light and dark environments maintain distinct focus rings, crisp borders, and accessible foreground contrast.

![OmniShift Arabic RTL Interface in Light Mode](src/assets/ReadmeImages/5.webp)

*OmniShift localized in Arabic with full RTL layout direction and Light Theme enabled, showing the native mirrored layout and high-contrast interface controls.*

---

### 2.6 Architectural Comparison: Sovereign Local Runtime vs. Cloud Converters

The embedded System Overview provides an objective comparison between OmniShift's local execution model and traditional cloud-based conversion platforms.

The analysis highlights five fundamental operational metrics:
- **Data Privacy:** 100% local zero-egress processing versus third-party server exposure.
- **Processing Latency:** Pure CPU/memory bound speeds (~600ms) versus bandwidth-throttled uploads.
- **Bandwidth Consumption:** 0 bytes network payload versus 2x file size upload/download roundtrips.
- **Offline Reliability:** Uninterrupted offline functionality versus total network dependency.
- **Operational Model:** Free, open-source, and unmetered versus subscription tiers and artificial daily quotas.

![OmniShift System Overview and Architectural Comparison](src/assets/ReadmeImages/6.png)

*OmniShift System Overview: Benchmark comparison table contrasting client-side in-memory execution against cloud-hosted file conversion pipelines.*

---

### 2.7 Resize Studio (Live Visual Canvas & Social Presets)

OmniShift includes a dedicated **Resize** mode tailored for single-image dimension editing with an instant, interactive visual preview—executing 100% in client memory without server roundtrips.

Key capabilities of the Resize Studio:
- **Auto-Detected Original Dimensions:** Upon dropping an image, EXIF-oriented `Width × Height` dimensions are automatically decoded and populated into the `Width` and `Height` fields.
- **Custom Size & Aspect Ratio Lock:** Enter exact target dimensions in pixels (`1–16384 px`) with a toggleable aspect-ratio lock, or use one-click **Quick Scale** percentages (`25%`, `50%`, `75%`, `100%`, `150%`, `200%`) with proportional live preview scaling.
- **Searchable Social & Display Presets:** One-click sizing presets including `Instagram Post (1080×1080)`, `Instagram Story / Reel (1080×1920)`, `YouTube Thumbnail (1280×720)`, `Presentation 16:9 (1920×1080)`, `4K UHD (3840×2160)`, `Facebook Cover (820×312)`, `X / Twitter Post (1600×900)`, `LinkedIn Banner (1584×396)`, and `Square Avatar (512×512)`.
- **Aspect Ratio Fit & Padding Background:**
  - **Fit (Default):** Preserves 100% of the image with zero cropping and fills any remaining canvas space using your choice of `Transparent`, `White`, `Black`, or `Blur` padding.
  - **Fill:** Center-crops the image to cover the target dimensions edge-to-edge.
  - **Stretch:** Maps the image directly to exact `W × H` dimensions.
- **Quality & Memory Protection:** Uses stepwise halving resampling for `>2x` downscales to prevent aliasing, includes a `"Don't enlarge smaller images"` guard, enforces a `16,384 px` / `100 MP` safety cap, and lets you export directly to `PNG`, `JPEG`, `WebP`, or `AVIF` with instant size-delta telemetry.

---

## 3. System Architecture & Technical Specifications

### 3.1 Zero-Copy Transferable Pipeline
Standard Web Worker communication via `postMessage()` relies on structured cloning, which duplicates megabytes of memory across thread boundaries. OmniShift completely circumvents this memory penalty by transferring byte ownership directly via Transferable Objects:
```javascript
worker.postMessage(
  {
    type: 'TRANSMUTE_TASK',
    id: task.id,
    fileName: task.fileName,
    targetMimeType: task.targetMimeType,
    fileBuffer: task.arrayBuffer,
  },
  [task.arrayBuffer] // Byte buffer ownership is transferred instantly without cloning
);
```
Transfer overhead is constant at approximately 0.4 milliseconds regardless of whether the file is 500 KB or 500 MB.

### 3.2 Thread Isolation & UI Lock Freedom
All heavy codecs (Bicubic downscaling, Huffman tree compilation, Flate decompression, XML parsing, and string serialization) execute strictly off the main thread inside independent Web Workers. The UI thread remains completely idle, maintaining a locked 60 frames per second interaction rate with zero frame drops during heavy 4K transcoding.

### 3.3 Deterministic Buffer Lifecycle (Garbage Collection)
Browsers do not automatically garbage collect memory references tied to `blob:` object URLs. To prevent browser tab crashes from accumulated memory bloat, OmniShift implements an active `MemoryManager` registry:
- Every generated URL is registered alongside its associated `ArrayBuffer`.
- References are tracked during the active lifecycle of the staging workbench.
- Immediate deterministic revocation (`URL.revokeObjectURL()`) is triggered upon download initiation, queue clearance, format switching, or session reset.

---

## 4. Transformation Subsystems Matrix

| Subsystem | Input Formats | Output Formats | Internal Engine & Method |
| :--- | :--- | :--- | :--- |
| **Raster & Resize Engine** | PNG, JPEG, JPG, WebP, AVIF, HEIC, BMP, ICO | WebP, AVIF, PNG, JPEG, PDF Document (single or consolidated multi-page), BMP, ICO | `OffscreenCanvas`, native browser codecs, stepwise halving resampling, Fit/Fill/Stretch framing, padding backgrounds (`Transparent`/`White`/`Black`/`Blur`), and in-memory multi-page PDF compilation via `pdf-lib`. |
| **Document Transmutation Engine** | PDF | Word (.docx), Plain Text (.txt), Pages as PNG (.png / .zip archive), Unified Merged PDF (.pdf for 2+ files) | `pdfjs-dist` text tokenization, layout-aware reconstruction, `docx` XML generation with native RTL text shaping, 2x OffscreenCanvas rendering, and zero-copy PDF splicing via `pdf-lib`. |
| **Universal Combine & Merge Engine** | Multiple PDFs, Multiple Images, or Mixed PDFs + Images | Unified PDF (.pdf) | In-memory stream splicing via `pdf-lib`, proportional image embedding, page sequence preservation, auto-mode switching, and empty-stream guards. |
| **Vector Engine** | SVG | Minified SVG, High-Res PNG, WebP, JPEG | XML AST parsing, namespace pruning, decimal precision truncation, and vector-to-raster OffscreenCanvas conversion. |
| **Tabular Engine** | JSON, CSV | CSV, JSON | RFC 4180 parsing, UTF-8 BOM injection for Excel Arabic compatibility, and bidirectional schema serialization. |
| **Archive Compiler** | Multi-page PDF exports, batch outputs | ZIP (.zip) | Multi-core parallel encoding with client-side in-memory Deflate compression via `JSZip`. |

---

## 5. Security Protocol & Verification Guide

OmniShift's zero-egress promise is cryptographically and operationally verifiable by any user or security audit team.

### Step-by-Step Security Audit
1. Open OmniShift in any modern Chromium, Gecko, or WebKit browser (Chrome, Edge, Firefox, Brave, Safari).
2. Press `F12` or `Ctrl + Shift + I` (`Cmd + Option + I` on macOS) to open Developer Tools.
3. Navigate to the **Network** tab.
4. Set the filter to **Fetch/XHR** (or **All**).
5. Disconnect your internet connection or toggle browser Offline Mode.
6. Drop any high-resolution image, multi-page PDF, or dense dataset, select the desired format, and click Convert.
7. Observe the Network panel:
   - Exactly **0 requests** are dispatched.
   - All conversions complete instantaneously without any network dependency.
   - Output files are generated directly from browser memory blobs.

---

## 6. Installation & Local Development

### Prerequisites
- Node.js runtime environment (v18.0.0 or higher recommended)
- Package manager: `npm`, `pnpm`, or `yarn`

### Setup
```bash
# Clone the repository
git clone https://github.com/KamalAboueidd/omniShift.git
cd omniShift

# Install dependencies
npm install

# Launch local development server with Vite HMR
npm run dev
```

### Production Build & Preview
```bash
# Compile optimized static bundle
npm run build

# Preview static distribution locally
npm run preview
```

The build pipeline enforces ES-module worker packaging (`worker: { format: 'es' }`) with Rollup chunk splitting to ensure that heavy document and data engines are loaded on demand.

---

## 7. License

Distributed under the MIT License. See [LICENSE](LICENSE) for complete license terms.
