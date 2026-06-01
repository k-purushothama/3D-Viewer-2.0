# 3D Surgical Viewer 2.0 — Onboarding & Architecture Report

> Generated from a multi-agent exploration of the codebase (6 parallel subsystem readers + synthesis). Verified inline against source. Date: 2026-05-30.

## 3D Surgical Viewer 2.0 — Executive Summary

**What it is:** A browser-only, client-side React + TypeScript + Three.js + Vite Single-Page Application for surgical/dental 3D planning. It loads patient/implant meshes (STL, OBJ, 3MF), supports measurement/annotation/sectioning/Boolean tools, organizes planning into multi-state "stages" (Pre-Op → custom → Post-Op), attaches clinical documents (PDF/PPTX/image "Reports"), and frames a clinical approve/reject/rework review workflow. There is **no backend or database** — all state lives in browser memory, IndexedDB, and serialized JSON/ZIP files the user downloads.

**Tech stack (from `package.json`):**
- **UI/runtime:** React 18.3, react-router-dom 6.28 (routes `/case/:id`, default `/case/demo`), Zustand 5.0 (8 stores), Radix UI primitives, lucide-react icons, CSS Modules + a single `branding.css` token sheet (dark default, light theme, brand accent `#f37021`).
- **3D engine:** three 0.160, three-mesh-bvh 0.7 (accelerated raycast), three-bvh-csg 0.0.17 (Booleans), Comlink 4.4 (Web Worker RPC).
- **Documents/persistence:** react-pdf 9.1 + pdfjs-dist 4.8.69 (pinned), qrcode.react 4.2, idb 8.0 (IndexedDB), nanoid 5.0, react-zoom-pan-pinch 3.6.
- **Build:** Vite 6.0, TypeScript 5.6 (ES2022, strict, project refs `tsconfig.app.json` + `tsconfig.node.json`), `@/` → `src/` alias. **No tests, no linting, no CI/CD, no Docker, no `.env` files.**

**Architecture style:** Layered SPA with a clean engine/UI split.
1. **App shell** (`src/app/`): `App.tsx` router → `PasswordGate` (soft SHA-256 staging gate, memory-only) → `AppShell` (Header / Sidebar 320px / Toolbar 62px / Viewport + StatusBar grid). Wraps children in `ViewerProvider` and `ReportsProvider`.
2. **Viewer engine** (`src/viewer/`): A non-React, EventBus-driven, registry-based 3D engine rooted at `SceneManager`, exposed to React via context + custom subscription hooks (`useSceneObjects`, `useStages`, etc.). This is the architectural center of gravity.
3. **Reports subsystem** (`src/reports/`): Client-abstraction (`ReportClient`) with an IndexedDB implementation (`LocalReportClient`), registry + upload pipeline + thumbnail/PPTX readers, designed to swap in a future `ApiReportClient` without UI changes.
4. **Serialization/workflow** (`src/serialization/` + `src/components/header|viewport|toolbar/`): Real bidirectional plan save/load (JSON with Base64 geometry), STL export, ZIP packaging, screenshot annotation; plus **mocked** sharing, versioning, and clinical approval/rework dialogs (toast placeholders awaiting a backend).

**Key cross-cutting patterns:** typed `EventBus` pub/sub in every subsystem; Registry pattern (CRUD + events + selection) for all persistent collections; unified `Command`-based `UndoStack` across all tools; "Stage-as-configuration" model (one shared `worldRoot`, stages are visibility+transform configs, not containers); Web Worker offload via Comlink + Transferable buffers for parsing and CSG; centralized `DisposalRegistry` for GPU resource cleanup; render-on-demand loop with continuous-render holds.

**Version note (flagged):** `package.json` declares `version: "1.0.0"`, `BrandMark` shows `v2.0.0`, and `PLAN_VERSION = '1.0'`. These three version identifiers are inconsistent in the source and serve different purposes (npm metadata vs. UI pill vs. save-file schema).

---

## Domain Model (evidenced in code only)

> Scope note: concepts below are extracted strictly from serialized schemas, type unions, registry contracts, and UI dialogs in the reports. Where a concept is named in UI but not persisted, it is marked as **aspirational/mocked**.

### Case
- The top-level grouping key. Routed as `/case/:id` (default `id = 'demo'`). `caseId` scopes the Reports subsystem (`ReportClient.list(caseId)`, IndexedDB `byCase` index) and is the unit of sharing and approval.
- **Aspirational:** there is no Case entity persisted in code beyond the route param + report scoping; case-status (pending/approved/rejected/rework) is not stored anywhere (only dialog toasts).

### Plan (the savable planning document)
- Serialized as `SavedPlanFile` (`PLAN_VERSION = '1.0'`, app id `orthoplan-3d-viewer`, ISO `createdAt`). Captures UI state (`activeStageId`, optional camera pose), Stages, Collections, SceneObjects, Planes, Sections, Annotations. Fully bidirectional (`buildPlanSnapshot` / `loadPlanFromText`). This is the concrete persisted artifact of a planning session.

### Stage (core surgical-planning concept)
- A named configuration of object visibility + per-object transform. **Protected stages: Pre-Op and Post-Op** (cannot be deleted); custom (intra-operative) stages can be created/renamed/reordered/removed.
- A `Stage` holds `members: Map<objectId, StageMember{visible, position, quaternion, scale}>`. Stages do **not** own geometry — all meshes live in a shared `worldRoot`; switching a stage applies its member config.
- Supports **animated transitions** (`StageAnimator`): lerp/slerp every object's pose between stages with eased progress, looping, dwell, and 0.1×–8× speed — i.e., visualizing the surgical change from one state to the next.

### SceneObject (planning artifact: anatomy / implant / derived geometry)
- Wraps a THREE.Mesh with id, fileName, ext, triangleCount, color, material **preset**, density, visibility, opacity, and a **`source` lineage**: `'loaded'` (imported model), `'primitive'` (generated shape), `'derived'` (Boolean/Mirror/Cut result). Export dialog groups by this lineage.
- **Material presets are surgically themed:** default (bone/anatomy), titanium, stainlessSteel, cobaltChrome (orthopedic prosthetics), PEEK (polymer), translucent, custom (density slider) — directly modeling implant materials.

### Collection
- User-named grouping of objects for the outliner/sidebar (metadata only: name, stageId, order, visibility).

### Plane / Section (reference & cutting geometry)
- **Plane:** stage-scoped reference plane created from three points, two-points-normal, or a **template (axial / coronal / sagittal)** aligned to the bounding box — explicitly radiological/anatomical planes.
- **Section:** a clipping plane bound to a Plane, with `side` (keep +n/−n half), `scope` (whole stage or specific objectIds), `offset`, and `enabled` — i.e., dissection/cross-section of anatomy.

### Annotation (measurement & notes)
- Kinds: **distance** (2 pts, mm readout), **angle** (3 pts, arc + degree readout), **spline** (2+ pts, closeable curve), **note3d** (pin + optional bubble + text). Each is stage-scoped, serializable, draggable, and selectable. Supports surgical-planning precision measurements.

### Camera & anatomical views
- Named views encode **surgical/radiological convention**: +Z = "superior" (patient head); lateral views use +Z up; axial (along ±Z) views use −Y up (radiology convention). Dual perspective/orthographic cameras.

### Report (clinical documents attached to a case)
- Kinds: `pdf | ppt | image`. Status state machine: `queued → uploading → converting → ready | failed`. Stored in IndexedDB with original blob + thumbnail. PPTX is parsed client-side for cover + embedded media only (no slide rendering); `.ppt` legacy and slide rendering require download/backend. Represents case documentation/report deliverables.

### Clinical review workflow (UI-modeled, backend-mocked)
- **Approve** (`ApproveCaseDialog`): reviewer must check a "reviewed/verified measurements, implant specs, planning details" consent box; optional comment captured for audit. Toast only.
- **Reject → Request Rework** (`RequestReworkDialog`): requires non-empty change details; "design team will be notified." Toast only.
- Implied **review loop:** Design (3D model creation) → Surgeon/clinical review → Approve OR Rework → Design revision → re-submit.
- **Aspirational/not in code:** multi-role enforcement (designer vs. surgeon vs. reviewer), case-status persistence, audit trail storage.

### Sharing & Versioning
- **Sharing:** time-limited (1/7/14/30-day), optional guest access, nanoid(16) token, QR code, email invite — link/QR/token real; backend/email/expiry/guest enforcement mocked.
- **Versioning:** UI implies iterative plan snapshots (preOp → intra-op adjustments → postOp), but `VersionSelector` is a non-functional skeleton.

### Regulatory framing
- `StatusBar`: "Pending 510K and CE approval. Current use at clinical discretion." — positions this as an FDA 510(k)/CE-pathway medical-device-class surgical planning tool, not yet cleared.

---

## Feature Inventory (by module)

### App Shell / Routing / Auth — `src/app/`
| Feature | Frontend files | Data flow | Tech debt / notes |
|---|---|---|---|
| Routing | `App.tsx` | `/case/:id`, fallback → `/case/demo` | No nested routes; case has no persisted entity |
| Password gate | `app/PasswordGate.tsx` | SHA-256 hash compared in-browser, unlock in React memory | Soft auth only; re-prompts every reload; not real security |
| Layout shell | `app/AppShell.tsx` | Header/Sidebar/Toolbar/Viewport/StatusBar grid; `uiStore.sidebarCollapsed` toggles `--sidebar-current-w` | — |
| Engine wiring | `app/ViewerProvider.tsx` (~493 lines) | Instantiates SceneManager + all registries + 10 tools, exposes context | Highest-churn file; central coupling point |

### Viewer Engine Core — `src/viewer/core/`, `scene/`, `stages/`, `raycast/`, `react/`
| Feature | Frontend files | Data flow | Tech debt / notes |
|---|---|---|---|
| Render loop | `core/SceneManager.ts`, `core/Renderer.ts` | RAF tick → WebGL + CSS2D passes; render-on-demand + continuous holds | preserveDrawingBuffer:false → screenshot must render+read same frame |
| Cameras | `core/CameraController.ts` | Dual persp/ortho, TrackballControls recreated on mode switch, momentum cleared | Named anatomical views hardcoded |
| Lighting | `core/LightingRig.ts` | 5-light clinical rig, intensity scaling | Shadows disabled by design |
| Events | `core/EventBus.ts`, `core/types.ts` | Typed generic pub/sub per subsystem | listener errors swallowed (logged) |
| GPU cleanup | `core/DisposalRegistry.ts` | track/dispose geometries, materials, textures, RTs | Dev-only leak warnings |
| Scene objects | `scene/SceneObject.ts`, `scene/SceneObjectRegistry.ts` | Mesh wrapper + registry; parents to `worldRoot`; origin-stage vs membership | — |
| Stages | `stages/Stage.ts`, `StageMember.ts`, `StageRegistry.ts`, `StageAnimator.ts`, `stageMath.ts` | Stage-as-config; `applyStage()` writes TRS to live meshes; animated transitions | Pre-Op/Post-Op protected |
| BVH raycast | `raycast/bvh.ts` | Monkey-patches THREE prototypes (three-mesh-bvh) | Global side-effect import |
| React bridge | `react/Viewport.tsx`, `react/css2d.ts`, hooks in `viewer/index.ts` | SceneManager lifetime = component lifetime; CSS2D overlay for labels | — |

### File Loading — `src/viewer/loaders/`
| Feature | Frontend files | Data flow | Tech debt / notes |
|---|---|---|---|
| Parse STL/OBJ/3MF | `loaders/parsers.worker.ts`, `LoaderService.ts`, `parserApi.ts`, `meshFactory.ts` | Validate → worker (Comlink, Transferable) → payload → BufferGeometry + BVH on main thread | Serial load; 200 MB cap |
| Validation | `loaders/fileTypes.ts` | ext/size/empty checks | — |
| Materials/colors | `loaders/materials.ts`, `colorPalette.ts` | Surgical presets + 10-color auto rotation | — |

### Tools / Geometry / Annotations — `src/viewer/tools/`, `annotations/`, `geometry/`, `sections/`, `csg/`, `primitives/`, `selection/`, `history/`
| Feature | Frontend files | Data flow | Tech debt / notes |
|---|---|---|---|
| Tool dispatch | `tools/Tool.ts`, `tools/ToolManager.ts` | Capture-phase DOM events, single active tool, injected ToolContext; selection precedence Annotation→Plane→Mesh | Coexists with TrackballControls |
| Distance/Angle | `tools/DistanceTool.ts`, `AngleTool.ts`, `MeasurementTool.ts`, `pointerToWorld.ts` | Click points → preview → finalize annotation → undo command | Can place on planes |
| Annotations | `annotations/Annotation.ts`, `AnnotationRegistry.ts`, `kinds/*`, handles | Registry CRUD + events; CSS2D labels; draggable control points | Spline/Note kinds under-documented |
| Planes | `geometry/Plane.ts`, `PlaneRegistry.ts`, `PlaneVisual.ts`, `PlaneFactory.ts`, `planeMath.ts` | 3-pt / 2-pt-normal / template (axial/coronal/sagittal); recompute on mutate | Stage-scoped |
| Sections | `sections/Section.ts`, `SectionRegistry.ts`, `SectionCapManager` | One THREE.Plane per section in material.clippingPlanes | Cap fill possibly out-of-scope v1 |
| Transform | `tools/TransformTool.ts` | Wraps TransformControls; custom pivot anchor; snap 1mm/5°; captures TRS to stage member; undo with before/after matrices | Scale removed per UX |
| Boolean/Cut | `tools/BooleanTool.ts`, `csg/CSGService.ts`, `csg.worker.ts`, `csgApi.ts` | 3-step pick A/B/op → worker (60s timeout, respawn) → preview → keep-all/replace-a; result is `derived` SceneObject | three-bvh-csg in worker |
| Mirror | `tools/` (MirrorTool), `planeMath.reflectionMatrix` | Reflect across plane, flip winding | — |
| Primitives | `primitives/PrimitiveFactory.ts`, `PrimitiveDefs.ts`, etc. | Generate box/sphere/cylinder as `primitive` source | Under-documented |
| Undo/redo | `history/UndoStack.ts` | Single unified Command stack; `recordApplied` for tool-feedback ops | Cmd/Ctrl+Z/Y |
| Selection | `selection/SceneObjectSelection.ts`, `SelectionHighlight.ts` | Single-select + highlight, events | — |

### Reports — `src/reports/`, `src/components/reports/`, `src/app/ReportsProvider.tsx`
| Feature | Frontend files | Data flow | Tech debt / notes |
|---|---|---|---|
| Storage abstraction | `reports/ReportClient.ts`, `LocalReportClient.ts` | IndexedDB `orthoplan-reports`, `byCase` index, on-the-fly object URLs | Swap point for future `ApiReportClient` |
| Registry/cache | `reports/ReportRegistry.ts` | In-memory event cache; `setAll()` on case switch | Mirrors SceneObjectRegistry |
| Upload pipeline | `reports/uploadPipeline.ts`, `react/useReportUpload.ts` | Parallelism=2 queue, AbortSignal cancel, progress to Zustand | Fake progress (IDB sync) |
| Validation | `reports/fileValidation.ts` | ext/MIME/size (100 MB) | — |
| Thumbnails | `reports/thumbnails.ts` | PDF first-page via pdf.js, image via createImageBitmap, PPT placeholder | — |
| PPTX reader | `reports/pptxReader.ts` | Hand-rolled ZIP parse (EOCD scan, DecompressionStream); cover + media only | No slide rendering client-side |
| Viewers | `components/reports/viewer/{ReportViewer,PdfReportViewer,ImageReportViewer,PptReportViewer}.tsx` | Modal; react-pdf, react-zoom-pan-pinch; PPT slideshow of media | Object URLs expire on reload |
| Gallery/UI | `components/reports/{ReportGallery,ReportCard,ReportDropZone,ReportUploadProgress,ReportStatusBadge}.tsx` | Drag-drop → pipeline → registry → re-render | — |

### Serialization / Export / Sharing / Workflow — `src/serialization/`, `src/components/header|viewport|toolbar/`
| Feature | Frontend files | Data flow | Status |
|---|---|---|---|
| Plan save/load | `serialization/planSerializer.ts` | JSON v1.0; geometry Base64; ordered teardown+restore; LoadResult counts | **Real** |
| STL export | `serialization/stlExporter.ts` | Bakes world matrix (planning pose) → binary STL; planes→quad STL | **Real** |
| ZIP packaging | `serialization/zipWriter.ts`, `components/toolbar/ExportDialog.tsx` | Stored-mode ZIP; groups by source (imported/derived/primitives/planes) | **Real** |
| Screenshot annotate | `components/header/ScreenshotAnnotateModal.tsx` | captureScreenshot → pen/rect/circle/text/eraser → PNG | **Real** (Send-to-Chat mocked) |
| Share case | `components/header/ShareCaseModal.tsx` | nanoid token, URL, QR | Link/QR real; **email/backend/expiry/guest mocked** |
| Versioning | `components/header/VersionSelector.tsx` | — | **Skeleton/mocked** |
| Approve/Rework | `components/viewport/{ApproveCaseDialog,RequestReworkDialog,ApproveRejectBar,StatusBar}.tsx` | Consent + comment/details captured | **Mocked** (toast only) |

### State stores — `src/store/` (Zustand)
`uiStore`, `stageStore`, `collectionsStore`, `toolStore`, `selectionStore`, `toastStore`, `loaderStore` (report uploads use a separate Zustand store). UI/transient state only; domain state lives in engine registries.

---

## Architecture Analysis

### Overall shape: modular monolith (single SPA bundle, strong internal boundaries)
The codebase is a single Vite bundle but is internally well-modularized into independent subsystems that communicate through typed EventBus instances and React context, not through global singletons. The dependency direction is clean: **React UI → context/hooks → engine registries/services → Three.js**. The engine (`src/viewer/`) has no React imports in its core (only the `react/` subfolder bridges), making it framework-agnostic in principle.

### Layering and boundaries
- **`src/app/`** — composition root. `ViewerProvider` (~493 lines) instantiates the entire engine object graph (`SceneManager`, `LoaderService`, all registries, `ToolManager`, `UndoStack`, `CSGService`, `PrimitiveFactory`, 10 tools) and exposes it via `ViewerContextValue`. `ReportsProvider` does the same for the reports stack (`LocalReportClient`, `ReportRegistry`, `UploadPipeline`), scoped by `caseId` from the route.
- **`src/viewer/core/`** — `SceneManager` is the orchestrator owning the render loop, dual renderer (WebGL + CSS2D overlay), `CameraController` (dual perspective/ortho), `LightingRig`, and all registries. Render-on-demand: `requestRender()` sets a flag; `beginContinuousRender()` ref-counts holds for drags/animation.
- **`src/viewer/scene/` + `stages/`** — the "Stage-as-configuration" model: a single `worldRoot: THREE.Group` holds every mesh; a `Stage` is a data record of per-object `{visible, position, quaternion, scale}` members. `applyStage()` writes member configs onto live meshes. This is the single most important domain-shaping design decision and recurs in serialization, transform capture, and animation.
- **`src/viewer/tools/`** — single-active-tool state machine (`ToolManager`) using capture-phase DOM listeners so it can intercept/coexist with TrackballControls. Tools receive an injected `ToolContext` (all registries + raycaster + history + bus). Selection precedence is hierarchical: Annotation → Plane → Mesh.
- **`src/reports/`** — clean ports-and-adapters: `ReportClient` interface (1:1 with a planned REST spec) + `LocalReportClient` (IndexedDB `orthoplan-reports` DB, `byCase` index, on-the-fly object URLs).
- **`src/serialization/`** — pure functions (`buildPlanSnapshot`, `loadPlanFromText`, `sceneObjectToStl`, `packZip`) operating on the manager.

### Coupling
- **Loose coupling via EventBus:** every registry emits `added/removed/changed/selected/cleared`; React hooks subscribe and re-render. UI never reaches into engine internals directly.
- **Tighter coupling at the composition root:** `ViewerProvider` knows about every engine class. This is intentional (it's the wiring layer) but makes it the highest-churn file and the place most affected by adding a subsystem.
- **Stage model coupling:** `TransformTool.captureTransform()`, `StageAnimator` interpolation, `applyStage()`, and `restoreSceneObject()` all depend on the exact StageMember TRS shape. Changing it touches four subsystems.
- **Zustand vs. EventBus duality:** UI-only state (theme, sidebar, tool options, toasts, upload progress) lives in 8 Zustand stores; engine/domain state lives in registries+EventBus. There are effectively **two state systems**; some concepts (active stage, active tool, selection) appear to be mirrored in both `stageStore`/`toolStore`/`selectionStore` and the engine registries — a potential source of drift (see Assumptions).

### Dead code / placeholders
- `VersionSelector.tsx` is a skeleton ("No versions" / "Save current as version…") with no storage or load logic.
- Sharing (`ShareCaseModal`): link/QR/token are real; email send, token storage, expiry/guest enforcement are toast-only placeholders.
- Approval workflow (`ApproveCaseDialog`, `RequestReworkDialog`, `ApproveRejectBar`): full UI + consent capture, but submission is a toast — no case-status persistence.
- "Send to Chat" in `ScreenshotAnnotateModal` is a placeholder.
- Section **cap fill rendering** infrastructure exists (stencil buffer enabled, `SectionCapManager` referenced) but caps were noted as out of scope for v1 (verify).

### Performance
- **Worker offload:** STL/OBJ/3MF parsing (`parsers.worker.ts`) and CSG (`csg.worker.ts`) run off-main-thread via Comlink with Transferable ArrayBuffers; geometry rebuilt on main thread in `meshFactory`.
- **BVH:** `three-mesh-bvh` monkey-patches `BufferGeometry.computeBoundsTree`/`Mesh.raycast`; BVH built per mesh at load for fast picking.
- **Render-on-demand + continuous holds:** avoids constant RAF rendering except during drags/animation.
- **GPU hygiene:** `DisposalRegistry` tracks geometries/materials/textures/render targets with dev-mode leak warnings.
- **Tuning:** pixel ratio clamped to 2, `matrixAutoUpdate=false` on meshes, frustum culling on, shadows off (clinical lighting needs no shadows), serial file loading to avoid memory spikes.
- **CSG robustness:** `CSGService.booleanOp()` races against a 60s timeout and respawns the worker on hang/crash with a user toast.
- **Reports caveat:** IndexedDB writes are synchronous, so `LocalReportClient` fakes a progress curve via `yieldToPaint()`. Whole files are loaded into memory (no streaming); 100 MB/file cap vs. typical ~50 MB origin quota means few large reports before hitting quota.

### Security (flagged as non-production by the code itself)
- `PasswordGate` is **soft auth**: a SHA-256 hash (`27da3c0f…`) embedded in the client, Web Crypto comparison (constant-time, quadratic throttle to 2.5s), unlock state in React memory only (re-prompts on reload). Explicitly "NOT real security," suitable for staging only.
- No CSP, SRI, server-side authz, malware scanning, or transport guarantees in-repo. `StatusBar` carries a regulatory disclaimer: "Pending 510K and CE approval. Current use at clinical discretion."

### Scalability
- **Strengths:** worker offload + BVH handle large meshes; engine is decoupled enough to retarget UI.
- **Limits:** all geometry kept in one `worldRoot` in memory; plan files embed full geometry as Base64 (large JSON); IndexedDB quota constrains report volume; no multi-tab sync (one tab's delete doesn't propagate); no backend means no cross-user collaboration, no real sharing/approval persistence yet.

---

## Assumptions & Unknowns

### Flagged inconsistencies in source
- **Version mismatch:** `package.json` = `1.0.0`, `BrandMark` pill = `v2.0.0`, `PLAN_VERSION` = `1.0`. Different identifiers, not reconciled. The product is referred to as "2.0" but the npm package metadata says 1.0.0.
- **DB name vs. app id:** IndexedDB DB is `orthoplan-reports` and plan-file `app` id is `orthoplan-3d-viewer`, while the product/brand is "3D Surgical." "orthoplan" appears to be an internal/legacy name — assumption, unverified.

### Subsystem report gaps
- The **shell-state-auth** subsystem report was returned essentially empty ("complete" placeholders). Most shell facts here are reconstructed from the **build-config-domain** report (App.tsx, PasswordGate, AppShell, ViewerProvider, stores). Treat the shell/state/auth details as second-hand unless re-verified directly.

### Engine unknowns (from viewer-core / tools-geometry reports)
- Exact internals of `StageAnimator` cross-fade and re-anchoring on speed change; how `applyStage` resolves conflicts between sidebar visibility and member visibility.
- `csg.worker.ts` three-bvh-csg integration details; preflight watertight/boundary-edge handling semantics.
- Annotation handle drag mechanics (`ControlPoint`, `HandleDragController`), and Spline/Note3D visualization specifics.
- Section **cap fill** rendering: stencil buffer is enabled and `SectionCapManager` exists, but whether caps actually render in v1 is unconfirmed.
- Primitive generation (`PrimitiveFactory`/`PrimitiveKind`) details.
- Selection: single-select is evidenced; `selectionStore` mentions "multi-select state" — whether multi-select is actually implemented is unconfirmed (possible Zustand-vs-engine divergence).

### State duplication assumption
- Active stage, active tool, and selection appear to exist both in Zustand stores (`stageStore`/`toolStore`/`selectionStore`) and in engine registries/EventBus. The synchronization mechanism between the two was not detailed; risk of drift is an **assumption**, not a confirmed bug.

### Reports unknowns
- Whether a backend REST spec actually exists for the planned `ApiReportClient` (the interface claims 1:1 mapping to "the spec's REST routes," but no spec file was seen).
- Real IndexedDB quota policy (code assumes ~50 MB; not verified).
- Whether PPTX full rendering will require a server (LibreOffice-style) or remain media-extraction-only.
- Multi-tab sync, malware scanning, accessibility/alt-text strategy — none implemented; requirement status unknown.

### Serialization/workflow unknowns
- Backend endpoints for share tokens, approvals, rework; case-status persistence model; role enforcement (designer/surgeon/reviewer); whether versions go to IndexedDB or a backend.
- Exact medical-device classification and 510(k) pathway (only the disclaimer string is in code).

### Build/deploy unknowns
- Deployment target (S3/Vercel/Nginx — unspecified); whether prod build emits source maps.
- Whether the `demo` case has bundled sample geometry or loads externally.
- The plaintext preimage of the password hash (intentionally undisclosed).
- Worker bundling: assumed handled automatically by Vite 6 for `.worker.ts`; not explicitly configured in `vite.config.ts`.

### Explicitly NOT inventing
- No clinical/surgical logic, role model, regulatory pathway specifics, or backend API contracts were inferred beyond what the dialogs, type unions, and serialized schemas literally encode. All "review loop," "multi-role," and "audit trail" concepts are marked aspirational where not persisted.

---

## Recommendations

### Safe extension points (designed for it)
1. **Backend integration via `ReportClient`:** Implement `ApiReportClient implements ReportClient` and swap it at `ReportsProvider` (one line). The interface is already 1:1 with planned REST routes; UI/registry/pipeline need no changes. Do the same conceptually for sharing/approval/versioning — define a thin `CaseStatusClient`/`ShareClient` interface mirroring `ReportClient` before wiring backends, so the mocked dialogs (`ApproveCaseDialog`, `RequestReworkDialog`, `ShareCaseModal`, `VersionSelector`) gain a single swap point.
2. **New tools:** Implement the `Tool` interface, register in the `ToolSet` and `ToolManager`, add to the toolbar. The injected `ToolContext` gives full engine access — no new globals. Wrap all mutations in `Command` objects pushed to `UndoStack` to inherit undo/redo for free.
3. **New annotation kinds / registries:** Follow the established Registry pattern (Map store + EventBus `added/removed/changed/selected/cleared` + selection) and add a corresponding `use*` subscription hook. Extend `SerializedAnnotation` dispatch in `planSerializer` restore.
4. **New persisted fields:** `SavedPlanFile` is versioned (`PLAN_VERSION`) with forward-compatible optional fields (camera was added post-1.0 this way). Add optional fields and bump the version; keep graceful-degradation fallbacks.

### Conventions to preserve for future changes
- **EventBus + Registry for domain state; Zustand for UI/transient state.** Don't put mesh/stage/annotation truth in Zustand. Resolve the apparent active-stage/tool/selection duplication by designating the engine registry as the single source of truth and making stores thin mirrors fed by EventBus subscriptions.
- **Stage-as-configuration:** never give a Stage its own THREE.Group; always go through `worldRoot` + StageMember TRS. Any new per-object state that varies by stage belongs in `StageMember` (and then in `applyStage`, `captureTransform`, `StageAnimator`, and `planSerializer` — the four coupled touchpoints).
- **GPU resources must be `track()`ed in `DisposalRegistry`** at creation so leak warnings stay meaningful.
- **Heavy geometry work goes to a Comlink worker with timeout + respawn** (mirror `CSGService`'s 60s race/respawn pattern). Use Transferable buffers; never touch DOM/renderer in workers.
- **Export reflects planning pose:** keep baking world matrices in `stlExporter`; downstream CAD/printing depends on it.

### Refactoring opportunities
1. **Add a test harness.** Zero tests today. Prioritize pure, high-value units: `planeMath` (reflection/normal/centroid), `planSerializer` round-trip (save→load equality), `zipWriter` (CRC/structure), `pptxReader` ZIP parsing, `fileValidation`, `StageAnimator` easing/interpolation. Vitest fits the Vite stack with near-zero config.
2. **Add linting/formatting + CI.** No ESLint/Prettier and no `.github/workflows`. A minimal GitHub Action running `tsc -b --noEmit` + lint + `vite build` would catch regressions; the project already has a `typecheck` script.
3. **Decompose `ViewerProvider` (~493 lines).** It's the central coupling and churn point. Extract engine construction into a factory (e.g., `createViewerEngine()`) returning the object graph, leaving the provider to host lifecycle + context only. Improves testability of wiring.
4. **Reconcile version identifiers** (`package.json` 1.0.0 vs `v2.0.0` pill vs `PLAN_VERSION` 1.0) and the `orthoplan` vs `3D Surgical` naming, to avoid confusion in support/serialized-file diagnostics.
5. **Reports robustness:** add IndexedDB quota detection/`navigator.storage.estimate()` and surface near-quota warnings; consider chunked/streaming upload when the backend arrives; add multi-tab coordination (BroadcastChannel) if concurrent same-case editing is in scope.
6. **Harden auth for production:** `PasswordGate` is explicitly soft. Before any non-staging deployment, move auth server-side and add CSP/SRI/HTTPS — the build-config report already calls these out.
7. **Make placeholder status visible:** the approve/reject/share/version features look functional but only toast. Until backends land, consider an explicit "preview/non-persistent" badge to prevent clinicians from assuming an approval was recorded — relevant given the medical-device disclaimer.

---

## Appendix: Per-subsystem deep-dive notes

The following are the raw, file-referenced exploration notes from each subsystem agent (source of the synthesis above).

## Subsystem: App shell, routing, state, auth (key: shell-state-auth)

Complete

**Key files:** complete

**Unknowns:** - complete

---

## Subsystem: Viewer engine core + loaders/workers (key: viewer-core)

# Three.js Viewer Engine Core & File Loading Pipeline

## Rendering Loop & Scene Graph Management

### SceneManager (src/viewer/core/SceneManager.ts)
The SceneManager is the central orchestrator of the entire viewer engine. It owns all subsystems and drives a **request-on-demand rendering loop** that can hold continuous rendering when tools require it.

**Rendering Architecture:**
- **Main RAF loop** (line 259-276): `tick()` runs on `requestAnimationFrame`, checking `needsRender` flag before rendering
- **Dual renderer output** (lines 273-274): WebGL renderer renders 3D geometry; CSS2D renderer overlay renders HTML labels (measurements, notes)
- **Continuous render holds** (lines 148-157): Tools like TransformControls call `beginContinuousRender()` which increments `continuousRenderHolds`. While > 0, every RAF frame renders. The returned release function decrements the counter
- **Render trigger**: `requestRender()` (line 137-139) just sets `needsRender = true`; actual frame waits for next RAF tick
- **Performance metric**: `bus.emit('rendered', { renderTime })` (line 275) reports frame time

**Scene Graph Structure:**
- Single `THREE.Scene` (line 65)
- **LightingRig** (lines 68-69): Clinical lighting with 5 lights (1 ambient + 1 hemisphere + 3 directional)
- **GridHelper** + **AxesHelper** (lines 71-76): Optional visibility toggles
- **StageRegistry.worldRoot** (line 105): Single shared `THREE.Group` holding all meshes from all stages; stages don't own geometry, only membership configurations

**Subsystem Ownership Chain:**
```
SceneManager
├── Renderer (THREE.WebGLRenderer) 
├── CSS2DRenderer (for HTML overlays)
├── CameraController (perspective + orthographic + TrackballControls)
├── LightingRig (5-light clinical rig)
├── StageRegistry (stage configs, worldRoot group, active stage state)
├── SceneObjectRegistry (mesh ↔ SceneObject bridge; adds meshes to worldRoot)
├── AnnotationRegistry + AnnotationLayer (measurement/note overlays)
├── PlaneRegistry + PlaneLayer (geometric planes)
├── SectionRegistry (cross-section caps)
├── ToolManager (transform, measure, boolean ops)
├── DisposalRegistry (GPU resource tracking)
└── UndoStack (command history)
```

**Resize Flow:**
- ViewerResizeObserver debounces ResizeObserver entries and fires `manager.resize(w, h)` on next RAF
- `resize()` (line 159-169): Updates renderer/css2d sizes, camera frustum, applies resolution to Line2 primitives, emits 'resize' event

**Disposal:**
- `dispose()` (lines 278-302): Cascading cleanup — cancels RAF, disposes all subsystems in dependency order, clears EventBus

---

### Renderer Configuration (src/viewer/core/Renderer.ts)
```javascript
// WebGL context setup (line 3-22):
- antialiasing enabled
- HIGH_PERFORMANCE power preference
- preserveDrawingBuffer: false (must render-then-read for screenshots)
- stencil buffer enabled (required for section-cap fill rendering)
- SRGB output color space
- ACESFilmic tone mapping (exposure 1.1)
- localClippingEnabled: true (for section planes)
- shadowMap disabled
```

---

## Camera Control

### CameraController (src/viewer/core/CameraController.ts)

**Dual-Camera Design:**
- PerspectiveCamera (FOV 35°, near 0.1, far 5000)
- OrthographicCamera (near -5000, far 5000, dynamic frustum)
- Single TrackballControls instance bound to active camera

**Mode Switching** (lines 96-125):
When switching perspective ↔ orthographic:
1. Capture current target and direction from active camera
2. Calculate distance to preserve zoom
3. Switch `this.mode`
4. Recreate TrackballControls (dispose old, attach to new camera)
5. Clear momentum state (snap `_movePrev/_moveCurr`, `_zoomStart/_zoomEnd`, `_panStart/_panEnd`) to prevent drift wobble
6. Call `onChange()` to trigger re-render

**Named Anatomical Views** (lines 11-19, 220-273):
Hardcoded direction vectors (Front=+Z, Back=-Z, Left=-X, Right=+X, Top=+Y, Bottom=-Y, Iso=(1,0.8,1).norm).
The `setView()` method applies view direction with **surgical convention**: +Z is "superior" (patient head direction), so camera up should align with +Z for lateral views. Exception: axial views (view along ±Z) use -Y as up (radiology convention).

**Fitbox & Reset State** (lines 156-191):
- Computes bounding sphere from Box3
- Calculates distance based on FOV and sphere radius with padding
- Captures reset state for `reset()` to restore
- Clears TrackballControls momentum
- Orthographic frustum updated: `orthoHalfHeight = radius * padding`

**Control Config** (lines 307-315):
```
rotateSpeed: 2.5, zoomSpeed: 1.4, panSpeed: 0.8
dynamicDampingFactor: 0.2 (momentum interpolation)
```

---

## Event Bus Pattern

### EventBus (src/viewer/core/EventBus.ts)

Minimal typed event emitter: generic over EventMap record type.

```typescript
// Generic interface
on<K extends keyof EventMap>(event: K, listener: Listener<EventMap[K]>): () => void
off<K extends keyof EventMap>(event: K, listener: Listener<EventMap[K]>): void
emit<K extends keyof EventMap>(event: K, payload: EventMap[K]): void
```

**Error Handling:** Each listener wrapped in try-catch; throws logged but don't propagate (line 28-31).

**ViewerEvents** (src/viewer/core/types.ts:14-29):
- `ready`: void
- `resize`: { width, height }
- `cameraChange`: { position, target }
- `cameraModeChange`: { mode }
- `stageChange`: { previous, current }
- `stagesChanged`: void (when stage list mutates)
- `stageMembersChanged`: { stageId } (when membership updates)
- `rendered`: { renderTime }
- `disposed`: void

---

## Lighting Rig

### LightingRig (src/viewer/core/LightingRig.ts)

**Clinical Lighting Recipe** for surgical planning (non-dramatic, balanced):
```
- AmbientLight: white, intensity 0.6
- HemisphereLight: sky #cfd9e8, ground #3a2f24, intensity 0.55
- DirectionalLight 1: #fff6e8, intensity 1.7, pos (1, 1.2, 0.9)
- DirectionalLight 2: #d8e6ff, intensity 0.5, pos (-1, -0.4, -0.6)
- DirectionalLight 3: #ffe9d0, intensity 0.5, pos (0, -0.6, -1)
```

**Intensity Scaling** (lines 50-56): `setIntensityScale(scale)` multiplies all baseIntensities by a factor.

All lights added to a single group parented to scene (line 69).

---

## Memory Management: DisposalRegistry

### DisposalRegistry (src/viewer/core/DisposalRegistry.ts)

**Resource Tracking for GPU Objects:**
Tracks BufferGeometry, Material, Texture, WebGLRenderTarget.

**Key Methods:**
- `track<T>(obj: T): T` — registers and returns object
- `disposeOne(obj)` (lines 37-64):
  - Materials: dispose texture references first, then material
  - Textures: close image resource if present, null image ref, dispose
  - Others: call `.dispose()`
- `disposeObject(obj: THREE.Object3D)` (lines 81-94): Recursively traverse, dispose all geometries/materials on meshes, remove from parent
- `disposeAll()` (lines 96-119): Snapshot array (disposing materials may chain-dispose textures), try-catch each, dev warning if leaked

**Material Texture Cleanup** (lines 66-75): Iterates all material properties, disposes any texture values found.

---

## 3D File Loading Pipeline

### File Type Support & Validation (src/viewer/loaders/fileTypes.ts)

**Supported Formats:** STL, OBJ, 3MF
- `SUPPORTED_EXTENSIONS: ['stl', 'obj', '3mf']`
- `SUPPORTED_ACCEPT = '.stl,.obj,.3mf'` (for file input accept attribute)
- `MAX_FILE_SIZE_BYTES = 200 MB`

**Validation** (lines 31-57):
```typescript
validateFile(file: File): FileValidationOk | FileValidationError
- Checks extension via detectExtension()
- Rejects empty files
- Rejects files > 200 MB
- Returns { ok: true, ext } or { ok: false, reason, message }
```

Error codes: `'unsupported' | 'parse-failed' | 'too-large' | 'empty'`

---

### LoaderService (src/viewer/loaders/LoaderService.ts)

**Architecture:**
- Spawns a worker from `parsers.worker.ts` at construction
- Wraps worker API with Comlink's `wrap<ParserApi>()` for typed RPC
- Color counter drives auto-coloring via PALETTE rotation

**Load Flow** (lines 49-78):
1. Serial file processing (loop, await each file)
2. For each file:
   - `validateFile()` check
   - Dispatch to worker: `parseSTL()`, `parseOBJ()`, or `parse3MF()`
   - Receive `ParsedMultiPayload` with typed arrays (Transferable ArrayBuffers)
   - For each parsed part:
     - `buildMeshFromPayload()` creates THREE.Mesh on main thread
     - Create SceneObject wrapping the mesh
     - Add to registry
3. If first load and stage was empty, `fitToActiveStage('front', 1.4)` 
4. Emit 'added' events; request render

**Result Type:**
```typescript
LoadOutcome<T> = LoadOk<T> | LoadError
LoadOk { ok: true, fileName, objects: T[] }
LoadError { ok: false, fileName, reason, message }
```

---

### Web Worker Parsing (src/viewer/loaders/parsers.worker.ts)

**Worker Responsibilities:**
- Never instantiates renderer or touches DOM
- Runs Three.js loaders (STLLoader, OBJLoader, ThreeMFLoader) synchronously
- Converts BufferGeometry → typed arrays
- Returns Transferable buffers via Comlink `transfer()`

**Export API** (line 177): `expose(api)` exposes the ParserApi interface.

**Parsing Functions:**

1. **STL** (lines 142-152):
   ```typescript
   const loader = new STLLoader()
   const geometry = loader.parse(buffer)
   → geometryToPayload() → transfer with Transferable ArrayBuffers
   ```

2. **OBJ** (lines 154-163):
   ```typescript
   const loader = new OBJLoader()
   const group = loader.parse(text)
   → extractMeshesFromGroup(group) → multiple parts possible
   ```

3. **3MF** (lines 165-174):
   ```typescript
   const loader = new ThreeMFLoader()
   const group = loader.parse(buffer)
   → extractMeshesFromGroup(group) → multiple parts from assembly
   ```

**Key Helper Functions:**

- `geometryToPayload()` (lines 27-98): Extracts position/normal/index/uv attributes from BufferGeometry, computes AABB bounding box by iterating positions, counts triangles, packs into ParsedGeometryPayload
- `bakeWorldTransform()` (lines 100-110): Clones geometry, applies mesh.matrixWorld to baked positions (handles per-mesh transforms from OBJ/3MF groups)
- `extractMeshesFromGroup()` (lines 112-128): Traverses group, bakes each mesh's transform, extracts geometry, collects payloads
- `buildTransferList()` (lines 130-139): Gathers all typed array `.buffer` properties for Comlink transfer ownership

**Transferable Mechanics:** ArrayBuffer ownership transferred to main thread; worker loses access after return.

---

### Mesh Factory (src/viewer/loaders/meshFactory.ts)

**Main Entry:** `buildMeshFromPayload()` (lines 11-77)

**Construction Steps:**
1. Create THREE.BufferGeometry, track in DisposalRegistry
2. Set 'position' attribute from payload.positions
3. Optionally set 'normal' if provided and matching length
4. Optionally set index from payload.indices
5. Optionally set 'uv' from payload.uvs
6. If no normals, compute vertex normals
7. Set bounding box from payload
8. **Compute BVH** (lines 49-55): Calls `geometry.computeBoundsTree()` if available (from three-mesh-bvh); wrapped in try-catch since it's monkey-patched
9. Create MeshStandardMaterial:
   - color (passed in, auto-assigned)
   - roughness: 0.55, metalness: 0.05 (default preset)
   - flatShading: false
   - side: DoubleSide (render both faces)
   - transparent/depthWrite: no transparency by default
10. Create Mesh, set userData.sceneObjectId, matrixAutoUpdate = false

---

## Material Presets & Coloring

### Materials (src/viewer/loaders/materials.ts)

**Presets for Surgical Planning:**

| Preset | Color | Roughness | Metalness | Use Case |
|--------|-------|-----------|-----------|----------|
| **default** | null (preserve) | 0.55 | 0.05 | Bone, anatomy |
| **titanium** | 0xb5b9bf | 0.32 | 0.85 | Implants, plates |
| **stainlessSteel** | 0xc6cbd2 | 0.18 | 0.95 | Polished bright |
| **cobaltChrome** | 0x9aa3af | 0.22 | 1.0 | Orthopedic prosthetics |
| **peek** | 0xd4c69b | 0.42 | 0.0 | Engineering polymer |
| **translucent** | 0xa3b1c2 | 0.4 | 0.0 | See-through overlay |
| **custom** | null | adjustable | adjustable | User density slider |

**Application** (lines 131-154):
- `applyMaterialPreset(material, preset)`: Calls spec.apply() which mutates roughness/metalness/flatShading/envMapIntensity
- `applyDensity(material, density: 0..1)`: Maps density → (roughness, metalness, envMapIntensity). Used by custom preset slider
  - density 0: fully matte (rough=0.95)
  - density 1: polished (rough=0.1)

---

### Color Palette (src/viewer/loaders/colorPalette.ts)

**Auto-Color Rotation** (line 5-16):
```typescript
PALETTE: [
  0xb59b8a, // tan
  0xe26d8a, // pink
  0xa097e5, // lavender
  0xc7b59a, // bone
  0x85af9a, // sage
  0x8b82e5, // iris
  0xe09a72, // peach
  0x9aabbf, // steel
  0xd9b98c, // wheat
  0x9c77e2, // purple
]
nextColor(usedCount): PALETTE[usedCount % 10]
```

**Utilities:**
- `hexString(value: number)`: Convert to '#rrggbb'
- `parseHexString(input)`: Parse '#rrggbb' back to number

---

## BVH Raycasting

### BVH Integration (src/viewer/raycast/bvh.ts)

**Side-Effect Import** (line 1-26):
Monkey-patches Three.js prototypes:
```typescript
THREE.BufferGeometry.prototype.computeBoundsTree = computeBoundsTree
THREE.BufferGeometry.prototype.disposeBoundsTree = disposeBoundsTree
THREE.Mesh.prototype.raycast = acceleratedRaycast
```

Source: `three-mesh-bvh` library.

**How It Works:**
- `computeBoundsTree()` (called in meshFactory line 51) builds a binary volume hierarchy for the geometry
- `acceleratedRaycast()` replaces default mesh raycast with BVH traversal (exponentially faster for complex meshes)
- Used by tools (MeasurementTool, SelectionHighlight) for precise 3D point picking on large models

---

## React Integration

### Viewport Component (src/viewer/react/Viewport.tsx)

**Component Contract:**
```typescript
Viewport({ onReady?, options? })
```

**Lifecycle** (lines 21-40):
- On mount: Create SceneManager with canvas + options
- Attach ViewerResizeObserver to container (debounces ResizeObserver to RAF frame)
- Call `onReady?.(manager)` callback for parent to subscribe
- Emit `bus.emit('ready', undefined)` 
- On unmount: Dispose observer + manager
- **Empty deps array** (line 39): SceneManager lifetime = component lifetime (survives re-renders)

**DOM Structure:**
```html
<div ref={containerRef} class={styles.container}>
  <canvas ref={canvasRef} class={styles.canvas} />
</div>
```

**ResizeObserver Flow:**
- ViewerResizeObserver observes container on constructor
- Fires once with current rect.width/height
- On resize, debounces to next RAF, calls `manager.resize(w, h)`

---

### CSS2D Renderer (src/viewer/react/css2d.ts)

**Purpose:** Overlay HTML labels (measurement readouts, note bubbles) over WebGL canvas using Three.js CSS2DRenderer.

**Setup** (lines 11-22):
```typescript
const renderer = new CSS2DRenderer()
const dom = renderer.domElement
dom.style: {
  position: 'absolute',
  inset: '0',           // top/right/bottom/left: 0
  width: '100%',
  height: '100%',
  pointerEvents: 'none' // Canvas stays interactive
}
dom.classList.add('viewer-css2d')
```

**Rendering:** 
- In SceneManager tick (line 274): `this.css2dRenderer.render(this.scene, camera)`
- CSS2D objects (CSS3DObject wrapping divs) project to 2D screen space
- Individual labels can override `pointerEvents: auto` to be clickable

**Memory:** CSS2D renderer created once per SceneManager, rendered every frame alongside WebGL pass.

---

## Scene Graph & Object Management

### SceneObject (src/viewer/scene/SceneObject.ts:1-150)

**Wrapper Class** around THREE.Mesh with mutable display state.

**Core Properties:**
- `id`: Unique identifier (nanoid)
- `fileName`: Mutable display name
- `mesh`: THREE.Mesh<BufferGeometry, MeshStandardMaterial>
- `stageId`: Origin stage (used for sidebar grouping)
- `collectionId`: User-assigned category
- `visible`, `opacity`, `color`, `preset`, `density`
- `triangleCount`, `ext` (file format)
- `source`: 'loaded' | 'primitive' | 'derived'

**Mutation Pattern:** All setters emit `onMutate(id)` callback to registry, which requests render.

**Material Application:**
- Constructor (lines 68-69): Set color, apply preset
- Opacity setter (lines 132-150): Update transparent/depthWrite based on threshold (translucent preset special-case)
- Density slider: Affects roughness/metalness via `applyDensity()`

**Method: replaceGeometry()** (lines 92-101): Swap mesh.geometry, return old geometry (used for undo).

---

### SceneObjectRegistry (src/viewer/scene/SceneObjectRegistry.ts:1-150)

**Central Object Store:**
- `byId`: Map<string, SceneObject>
- `byOriginStage`: Map<string, Set<string>> (for sidebar grouping)

**Add Flow** (lines 50-83):
1. Parent mesh to `stages.worldRoot` (not to a stage-specific group)
2. Record in `byId` and `byOriginStage`
3. Register object as member of target stages (or protected stages if not specified)
4. Re-apply active stage to show/hide the new object's membership
5. Emit 'added' event

**Membership vs Origin Stage:**
- **Origin stage**: Where object "came from"; used for sidebar tabs
- **Membership**: Which stages render this object (per Stage.members, stored with transforms)

**Query Methods:**
- `listByStage(stageId)`: Origin stage grouping (for sidebar)
- `listMembersOfStage(stageId)`: Actual members (what renders)
- `listByCollection()`: Filter by user category

---

### StageRegistry (src/viewer/stages/StageRegistry.ts:1-100)

**Conceptual Shift:**
- **Old model**: Each stage owned a THREE.Group; objects lived under their stage
- **New model**: All objects live in shared `worldRoot`; a Stage is a configuration record

**StageRegistry Owns:**
- `worldRoot: THREE.Group` (single container for all meshes)
- `stages: Map<string, Stage>` (Stage data: id, label, protected flag, members list)
- `order: string[]` (display ordering)
- `activeId: string | null` (which stage is rendering)
- `nonMemberPeek: Map<stageId, Set<objectId>>` (transient "show non-member" set for Eye toggle)

**CRUD:**
- `createStage()`: Add to map, push to order, emit 'stagesChanged'
- `renameStage()`: Update label
- `removeStage()`: Delete (if not protected), cleanup nonMemberPeek, re-activate fallback
- `reorder()`: Splice order array

**Stage Concept:**
A Stage.members list contains StageMember entries (objectId, visible flag, transform: position/quaternion/scale).
When `setActive(stageId)` is called, `applyStage()` reads each member and writes its transform + visibility to the live mesh in worldRoot.

---

## React Hooks (Implicit from Index)

Index exports React integration hooks (src/viewer/index.ts:195-203):
- `useSceneObjects()`: Subscribe to added/removed/changed events
- `useAnnotations()`: Subscribe to annotation registry events
- `usePlanes()`: Subscribe to plane registry
- `useSections()`: Subscribe to section registry
- `useSelectedObjectId()`: Selected object ID state
- `useStages()`: Subscribe to stage changes
- `useStageAnimation()`: Monitor stage animation progress

These are custom hooks that subscribe to EventBus and re-render on changes.

---

## Data Flow Summary

```
File Input
  ↓
LoaderService.loadFiles()
  ↓ (serial)
validateFile() + dispatch to worker
  ↓ (async, Comlink transfer)
parsers.worker: parseSTL/OBJ/3MF()
  → THREE.js Loaders
  → geometryToPayload() → Transferable typed arrays
  ↓ (return via Comlink)
buildMeshFromPayload() on main thread
  → BufferGeometry with position/normal/index/uv
  → computeBoundsTree() for raycasting
  → MeshStandardMaterial (default preset)
  ↓
SceneObject wrapper
  ↓
SceneObjectRegistry.add() → worldRoot
  ↓
Stage membership records
  ↓
SceneManager.requestRender() → next RAF tick
  ↓
renderer.render(scene, camera) + css2dRenderer.render()
  → WebGL pass (meshes, lights, shadows, sections)
  → CSS2D pass (overlay labels)
```

---

## Key Design Patterns

1. **Event Bus Pattern**: Typed, generic EventBus; every subsystem has one; React hooks subscribe
2. **Disposal Registry**: Centralized GPU resource tracking; deterministic cleanup on unmount
3. **Web Worker Offloading**: Heavy parsing off main thread; Comlink RPC + Transferable buffers
4. **Render-On-Demand + Continuous Holds**: Efficiency + tool responsiveness
5. **Dual Camera**: Preserve view angle when switching perspective ↔ orthographic
6. **Momentum Clearing**: Explicit trackball state sync prevents wobble after camera jump
7. **Shared worldRoot**: All objects in one group; stages are membership configs, not containers
8. **Material Presets**: Surgical domain-specific (titanium, PEEK, etc.); color + PBR coupling
9. **BVH Monkey-Patching**: Global geometry enhancement for fast raycasting on load
10. **CSS2D Overlay**: Separate pass for interactive labels; pointer-events: none on container

---

## Performance Considerations

- **preserveDrawingBuffer: false**: Screenshot requires render + read on same frame
- **matrixAutoUpdate: false** on meshes: Manual control when transforms needed
- **frustumCulled: true**: Three.js handles view-frustum culling
- **shadowMap disabled**: Clinical use doesn't need shadows
- **stencil buffer**: Minimal cost but required for section-cap fill
- **Pixel ratio clamped to 2**: Prevents excessive VRAM on high-DPI displays
- **Serial file loading**: Prevents memory spikes on large batches


**Key files:** src/viewer/index.ts, src/viewer/core/SceneManager.ts, src/viewer/core/Renderer.ts, src/viewer/core/CameraController.ts, src/viewer/core/EventBus.ts, src/viewer/core/LightingRig.ts, src/viewer/core/DisposalRegistry.ts, src/viewer/core/ResizeObserver.ts, src/viewer/core/types.ts, src/viewer/loaders/LoaderService.ts, src/viewer/loaders/parserApi.ts, src/viewer/loaders/parsers.worker.ts, src/viewer/loaders/meshFactory.ts, src/viewer/loaders/materials.ts, src/viewer/loaders/colorPalette.ts, src/viewer/loaders/fileTypes.ts, src/viewer/loaders/types.ts, src/viewer/raycast/bvh.ts, src/viewer/react/Viewport.tsx, src/viewer/react/css2d.ts, src/viewer/scene/SceneObject.ts, src/viewer/scene/SceneObjectRegistry.ts, src/viewer/stages/StageRegistry.ts

**Unknowns:** - What specific implementations exist in Stage.ts and StageMember.ts beyond what's implied by StageRegistry?
- How does AnnotationLayer.ts integrate with SceneManager's dual-render pipeline?
- What does SelectionHighlight.ts do for BVH raycasting intersection testing?
- What transformations are applied in ToolManager / TransformTool to leverage continuous render holds?
- How does StageAnimator interpolate stage transforms across frames?
- Are there any compute shaders or custom rendering techniques in the CSG service?
- What is the full contract for CSS2DObject wrapping in annotation/label creation?
- How does the serialization layer (saveState/loadState) handle stage membership transforms?

---

## Subsystem: Tools, geometry, annotations, primitives, stages (key: tools-geometry)

# 3D Viewer: Tools, Geometry, and Interactive Subsystems

## Overview

The 3D Viewer architecture is built on a clean separation of concerns: **Tools** implement user interactions, **Registries** manage persistent collections, **Geometry** defines reference planes and section clipping, and **Stages** enable multi-state surgical planning. The undo/redo system is unified across all tools via a single `UndoStack`, and CSG boolean operations are offloaded to a worker thread for robustness.

---

## Tool Architecture (src/viewer/tools/)

### Tool Base Interface (`Tool.ts`, lines 12–61)
- **ToolId Union** (line 12–23): `'none' | 'distance' | 'angle' | 'spline' | 'note3d' | 'transform' | 'plane' | 'mirror' | 'section' | 'cut' | 'boolean'`
- **ToolContext** (line 37–50): Shared dependencies injected into every tool:
  - `manager` (SceneManager) — scene, camera, renderer, registry
  - `stages`, `annotations`, `sceneObjects`, `selection` — all registries
  - `planes`, `sections` — geometry registries
  - `raycaster`, `pointer` (THREE.Vector2) — kept in sync by ToolManager
  - `history` (UndoStack) — unified undo/redo
  - `bus` (EventBus) — tool-specific events
- **Tool Interface** (line 52–61): Minimal contract — `activate()`, `deactivate()`, pointer/click/keyboard handlers
- **ToolEvents** (line 25–31): `draftStart`, `draftCancel`, `draftFinalize`, `toolChange` — emitted by active tool

### ToolManager (`ToolManager.ts`, lines 50–536)

Single-active-tool state machine with capture-phase DOM listeners. Owns the raycaster and pointer state.

**Event Flow** (lines 87–118):
- Attaches to canvas via `attach()` with `{ capture: true }` so it intercepts before TrackballControls
- Pointer events update NDC (`updatePointerNDC`, line 158–169) and maintain raycaster sync

**Click Handling** (line 222–351):
1. **Handle drag priority** (line 202–206): If dragging an annotation handle, stop propagation immediately
2. **Pending click tracking** (line 213–219): Record pointerdown but do NOT stop propagation — TrackballControls needs the event for camera rotation
3. **Resolution on pointerup** (line 244–348): If move distance < 4px, treat as confirmed click:
   - **Selection precedence**: Annotation visual → Plane visual → Loaded mesh → Active tool placement → Deselect all
   - **Point-placement tools** (line 29–31): Distance, Angle, Spline, Note3D allow placement ON planes (via `isPointPlacementTool()`)
   - Planes intercepted during tool step 1/2 only if tool opts in

**Keyboard** (line 371–462):
- **Delete/Backspace**: Remove selected annotation (`onKeyDown` line 383–390)
- **Escape**: Cancel draft, clear drag, clear selection, deactivate tool (line 395–430) — single "get me out of everything" key
- **Cmd/Ctrl+Z/Y**: Undo/Redo (line 434–446)
- **Shift+Arrow**: Orbit camera (line 453–459) — 5° or 45° increments via `applyArrowOrbit()`

**Stage Change** (line 140–152): On `stageChange` event:
- Cancel drag controller, clear pending click
- Reinit active tool
- Clear all selections (annotations, objects, planes)

---

## Measurement Tools & Annotations

### MeasurementTool Base Class (`MeasurementTool.ts`, lines 12–308)

Abstract base for tools that build annotations from clicked points. Subclasses implement:
- `requiredPoints` — number or `'unbounded'`
- `finalize(points)` — return Annotation or null
- `renderPreview()` — update preview line/label

**Draft State** (line 18–25):
- `points: DraftPoint[]` — placed points with position, surface normal, scene object back-reference
- `preview: DraftPoint | null` — cursor position (null = off-surface)
- `previewLine: ThickLine` — dashed line showing path so far
- `ghostHandle: Mesh` — orange preview sphere, screen-constant scaled (line 144–162)
- `liveLabel: MeasurementLabel` — real-time distance/angle display

**Lifecycle** (line 51–57):
- `activate()` → `beginDraft()`: Create visual group, preview line, ghost handle, label (line 60–121)
- `deactivate()` → `cancelDraft()`: Tear down visuals (line 123–132)
- `resetDraft()`: Clear points but keep draft state (line 134–142)

**Point Resolution** (line 169–179):
- `resolveCursor()`: Raycast against meshes + planes (if `includePlanes: true`)
- Returns `DraftPoint` with position, surface normal, linked sceneObjectId
- Measurement tools pass `includePlanes: true` so a plane is a valid measurement target

**Finalization** (line 288–308):
- `commitFinalize()` called when required points reached or user presses Enter/dblclick
- Calls `finalize()` to build annotation, auto-select it
- Emit `draftFinalize` event with annotation ID
- `resetDraft()` to allow chaining placements

### DistanceTool (`DistanceTool.ts`)
- **requiredPoints**: 2
- **finalize()** (line 16–55): Creates `DistanceAnnotation`, wraps in undo Command
  - Command uses `recordApplied()` (line 53) since the annotation is already added during tool feedback
  - On undo: remove by ID, nullify instance; on redo: rebuild from closure
- **renderPreview()** (line 57–76): Show line between two points, midpoint label with distance in mm

### AngleTool (`AngleTool.ts`)
- **requiredPoints**: 3 (vertex, two ray endpoints)
- **finalize()** (line 16–56): Creates `AngleAnnotation`
- **renderPreview()** (line 58–98): 
  - 1 point: line P1→cursor
  - 2 points: polyline P1, V (committed), cursor (preview)
  - Draws live arc near vertex with degree readout (via `sampleAngleArc()`)

### DistanceAnnotation (`DistanceAnnotation.ts`, lines 19–63)
- **Control points**: Two draggable points with handles
- **Visuals**: 
  - `ThickLine` for the distance line (lines 45–56)
  - `MeasurementLabel` for readout (line 58–60)
- **Selection styling** (line 82–89): Brighter orange + thicker line when selected
- **Serialization**: Points array with position/normal/sceneObjectId back-references

### Annotation Base Class (`Annotation.ts`, lines 44–147)
- **Shared properties**: id, kind, stageId, group (THREE.Group for visuals), createdAt, label, visible, selected
- **Abstract methods**: `controlPoints`, `refreshGeometry()`, `serialize()`, `dispose()`
- **Selection styling**: `applySelectionStyle()` override for kind-specific visuals
- **Bounding box** (line 88–94): For "fly to annotation" sidebar action
- **CSS2D handling** (line 110–130): Toggle DOM visibility alongside Object3D.visible for labels

---

## Registry Pattern (Registries)

All registries follow a common pattern: Map-based store, EventBus for change notifications, selection state, filtering by stage/kind.

### AnnotationRegistry (`AnnotationRegistry.ts`)
- **Events** (line 7–14): `added`, `removed`, `changed`, `selected`, `cleared`
- **Lifecycle**:
  - `add()` (line 32–49): Insert into byId/byStage maps, attach change handler, emit `added`, request render
  - `remove()` (line 51–62): Clear selection if removed, dispose visuals, emit `removed`
  - `list()`, `listByStage()`, `listByKind()` — query helpers
  - `select(id)` (line 87–100): Update visual selection state on old/new, emit `selected`
- **Change hook** (line 117–120): Called by every annotation; emits `changed` + `requestRender()`

### PlaneRegistry (`PlaneRegistry.ts`)
- **Similar structure** to AnnotationRegistry
- **Events**: `added`, `removed`, `changed`, `selected`, `cleared`
- **listByStage()** (line 66–75): Planes are stage-scoped
- **select()** updates plane.setSelected() visual state

### SectionRegistry (inferred from Section.ts, SectionRegistry.ts pattern)
- Owns clipping planes bound to Plane objects
- Manages scope (stage-wide or per-object subset)
- Recomputes THREE.Plane matrices on parent Plane changes

### SceneObjectRegistry (inferred from references)
- Owns all loaded/derived SceneObject instances
- `list()` returns all objects in the global pool
- Selection reflects the currently-highlighted mesh
- Events: `changed`, `selected`

### StageRegistry (`StageRegistry.ts`, lines 23–331)
- **worldRoot** (line 24, 40–42): Shared THREE.Group under scene that holds all SceneObject meshes
- **Stage-as-config model** (line 11–21): 
  - Before: each Stage owned a THREE.Group; switching hid/showed groups
  - After: all objects in worldRoot; Stage is a data configuration (visibility + transform per object)
- **applyStage()** (line 151–179): Push active stage's member config onto live meshes
  - Each member has: visible, position, quaternion, scale
  - Non-members: hidden (unless peeked via sidebar Eye icon)
  - Skip transforms if object explicitly hidden in sidebar
- **Non-member peek** (line 228–256): Transient per-stage visibility override, never persists
- **captureTransform()** (line 276–291): Called by TransformTool after gizmo drag — write mesh pose back to stage member

---

## Geometry Subsystems

### Plane (`Plane.ts`, lines 52–212)

A reference plane with math + visual representations. Planes are stage-scoped.

**Origin Types** (line 18–26):
- `'three-points'`: Click three points, compute plane from their normal + centroid
- `'two-points-normal'`: Two coplanar points + explicit unit normal (generic, used for editing)
- `'template'`: Built-in axial/coronal/sagittal aligned to stage bounding box + user-picked point

**Mutations** (line 80–195):
- `recompute()` (line 138–157): Recalculate point + normal + mathPlane from origin
- `translateAlongNormal(delta)` (line 160–177): Slide plane along its normal
- `flipNormal()` (line 179–187): Negate normal
- `setSize(side)` (line 189–195): Quad half-side
- Each mutation emits via `_onChange` → registry → UI updates

**Serialization** (line 197–207): id, stageId, label, point, normal, size, visible

**Visual** (field `visual: PlaneVisual`): Owns quad geometry + outline + label mesh

### PlaneVisual (`PlaneVisual.ts`)
- Creates a quad mesh in local +XY, extends ±size from origin
- Rotates via `lookAt()` to align +Z with plane normal
- Holds outline frame for selection highlight
- Label positioned at plane center
- Updates on `update(point, normal, size, label)`

### Plane Math (`planeMath.ts`)
- `normalFromThreePoints()` (line 4–14): Cross product of two edge vectors; returns null if coplanar
- `centroid()` (line 17–22): Average of N points
- `reflectionMatrix()` (line 33–64): 3D mirror matrix using M = T(p) · R · T(-p) where R = I − 2nn^T
- `flipWinding()` (line 71–95): Reverse triangle index order for reflection (flips face normals)
- `boxDiagonal()` (line 98–103): For proportional plane sizing

### PlaneFactory (`PlaneFactory.ts`)
- `planeFromThreePoints()`: Create from 3 clicked points
- `planeFromTemplate()`: Create axial/coronal/sagittal aligned to bounding box center

### Section (`Section.ts`, lines 26–102)

Clipping plane bound to a Plane object. Owns ONE THREE.Plane used in shader clipping.

**Properties** (line 28–46):
- `side: 'positive' | 'negative'` — keep the +n or −n half-space
- `scope: 'stage' | { objectIds: string[] }` — clip all stage objects or a subset
- `enabled: boolean`
- `offset: number` — translation along plane normal (additive with plane's own point)

**Recompute** (line 96–101): 
- THREE.Plane equation: n·x + constant = 0
- Material clipping discards fragments where this evaluates NEGATIVE
- So 'positive' keeps +n side (normal unchanged), 'negative' flips normal

---

## Transform Tool (`TransformTool.ts`)

Wraps three.js `TransformControls` with custom pivot, snapping, stage capture, and undo.

**Modes** (line 12):
- `'translate'` — move the object
- `'rotate'` — orbit around pivot
- Scale was intentionally removed per surgical UX feedback

**Pivot System** (line 64–72):
- `customPivot: Vector3 | null` — explicit world-space point, or null = use bounding box center
- `pivotAnchor: Group` — temporary wrapper that reparents the mesh so gizmo orbits the pivot
- `pivotPickMode: boolean` — next viewport click on the mesh becomes the pivot

**Attachment** (line 138–150):
- Attach to selected SceneObject OR selected Plane (via `refreshAttachment()`)
- Only one target at a time (object takes precedence)

**Gizmo Lifecycle** (line 81–135, 152–182):
- `activate()`: Create TransformControls, bind to camera + dom, attach to current selection
- Listen to `dragging-changed` event → disable camera controls during drag, acquire continuous render hold
- `deactivate()`: Tear down pivot anchor, detach gizmo, re-enable camera

**Drag End** (line 467–618):
- **Plane drag**: Extract new point + normal from visual group's world position/quaternion, write back to plane origin
- **Mesh drag**: 
  - Bake pivot anchor (reparent mesh back to worldRoot)
  - Capture transform into active stage's member via `captureTransform()`
  - Create undo command with before/after matrices

**Snapping** (line 240–249):
- `translationSnap: 1 mm`
- `rotationSnap: 5°` (or 45° with Ctrl)

---

## Stages & Animation

### Stage (`Stage.ts`)

Pure data — a configuration of SceneObject visibility + transforms.

**Members** (line 23):
- Map<objectId, StageMember> where each member has: visible, position [x,y,z], quaternion [x,y,z,w], scale [x,y,z]
- `addMember()` with optional seed (for cloning from another stage, e.g., boolean result inherits operand poses)

**Serialization** (line 82–95): All members as JSON

### StageMember (`StageMember.ts`)
- objectId, visible, position, quaternion, scale
- Fully mutable; written by `Stage.updateMember()`

### StageRegistry (`StageRegistry.ts`)

Manages all stages and the shared worldRoot.

**Stage Creation/Deletion** (line 52–86):
- `createStage()`: Add to map + order array, emit `stagesChanged`
- `renameStage()`: Update label
- `removeStage()`: Filter order, clear non-member peek, auto-switch if active, emit `stagesChanged`
- Protected stages (Pre-Op, Post-Op) cannot be deleted

**applyStage()** (line 151–179):
- Iterate all SceneObjects
- For each: get member from target stage, write visible + TRS to mesh, or hide if non-member
- Non-members: check transient peek set, use sidebar visibility flag

**Transform Capture** (line 276–291):
- Called by TransformTool after gizmo drag
- Write mesh.position/quaternion/scale into stage member (creating member if absent)

**Reset Transform** (line 294–305):
- Snapshot current mesh pose as identity for a member (zero TRS)

### StageAnimator (`StageAnimator.ts`, lines 65–442)

Smoothly morph every shared mesh from one stage's pose to another, with optional looping + dwell.

**State Machine** (line 66–80):
- States: `'idle' | 'playing' | 'paused' | 'dwelling'`
- Transitions: idle → playing → dwelling (loop) → playing → … OR paused ↔ playing/dwelling

**Interpolation** (line 399–430):
- Snapshot every object's start pose when transition begins (world-space, from current live mesh state)
- Eased progress `t` ∈ [0,1] via `easeInOutCubic()`
- For each object: `lerp(start.position, target.position, t)`, `slerp(start.quaternion, target.quaternion, t)`, same for scale
- Visibility: cross-fade from start to target at t=0.5 if one is hidden

**Controls** (line 142–229):
- `play(toStageId)` — single transition from current active to target
- `playLoop()` — continuous through all stages in order
- `pause()` / `resume()` — hold at current t or dwell time
- `setSpeed(multiplier)` — 0.1x to 8x, re-anchors on change so curve stays continuous
- `setDwellMs()` — pause between loop iterations

**Rendering** (line 96–105):
- Acquires continuous-render hold during play/dwell so animation doesn't stutter
- Each tick: compute t, call `applyInterpolated()`, emit progress, check if finished

---

## CSG Boolean Operations

### CSGService (`CSGService.ts`, lines 38–148)

Main-thread orchestrator for boolean ops via a worker with timeout robustness.

**Worker Lifecycle** (line 52–80):
- `spawnWorker()`: Create web worker from `csg.worker.ts`, wrap with Comlink
- `respawnWorker()`: Terminate + respawn on timeout or crash
- Error/messageerror events trigger respawn + user notice

**booleanOp()** (line 91–131):
- Race operation against timeout (default 60s)
- On timeout: respawn worker + notify user
- Return `{ ok: false, reason }` on error or timeout
- On timeout: user sees toast, can retry with simpler meshes

**geometryToPayload()** (line 154–204):
- Serialize BufferGeometry → `ParsedGeometryPayload` (positions, normals, indices, bounding box, triangle count)
- Used by BooleanTool to ship operand geometry to worker

### CSG API Contract (`csgApi.ts`)

**BooleanRequest** (line 5–13):
- opId, a/b payloads, 16-element column-major matrices (mesh.matrix.toArray() format), op ('union' | 'subtract' | 'intersect')

**BooleanResult** (line 35):
- Success: `{ ok: true, payload, preflight: { aWatertight, bWatertight, aBoundaryEdges, bBoundaryEdges } }`
- Failure: `{ ok: false, reason }`

### BooleanTool (`BooleanTool.ts`, lines 65–620)

Three-step tool: pick A, pick B, choose op + preview + apply.

**State** (line 29–46):
- `step: 'pick-a' | 'pick-b' | 'choose-op'`
- `aId, bId, op, resultMode`
- `computing: boolean` — true while preview request in-flight
- `emptyResult: boolean` — latest preview had zero triangles
- `preflight: { aWatertight, bWatertight, aBoundaryEdges, bBoundaryEdges }`

**Step 1: Pick A** (line 227–231):
- `onClick()` reads selection set by ToolManager, store as aId, advance to pick-b

**Step 2: Pick B** (line 233–246):
- Validate: B ≠ A, both in same stage
- Store bId, advance to choose-op

**Step 3: Preview + Apply** (line 359–423):
- `maybePreview()`: Async worker call with A/B geometry + matrices + op
- Display preview mesh in worldRoot (orange, semi-transparent, 70% opacity)
- Hide operands so user sees preview clearly
- Store result for apply

**Result Modes** (line 202–206):
- `'keep-all'`: Create new SceneObject with result, inherit membership from union of A/B stages
- `'replace-a'`: Replace A's geometry + transform, rename A, reset to identity

**Commands** (line 531–606):
- Undo: remove result (keep-all) or restore old geometry/transform/name (replace-a)
- Redo: rebuild is no-op for keep-all (object already disposed); replace-a re-applies geometry

**Keyboard Shortcuts** (line 257–286):
- 1/2/3: Set union/subtract/intersect
- Tab: Swap A ↔ B
- Enter: Apply
- Esc: Back (step 1 → out of tool)

---

## Undo/Redo System (`UndoStack.ts`)

Single unified stack across all tools (Cmd+Z reverses last action regardless of context).

**Command Interface** (line 3–7):
```typescript
interface Command {
  do(): void;    // Execute the action
  undo(): void;  // Reverse it
  label: string; // Human-readable for debug
}
```

**Lifecycle** (line 25–55):
- `push(cmd)`: Execute `do()`, record on undo stack, clear redo stack
- `recordApplied(cmd)`: Record command that's already executed (no re-do); used by tools that apply during feedback
- `undo()`: Pop undo, call `undo()`, push to redo stack
- `redo()`: Pop redo, call `do()`, push to undo stack
- `canUndo() / canRedo()`: Query state

**Events** (line 21): `changed` — emitted after undo/redo/push with `{ canUndo, canRedo }`

---

## Pointer-to-World Raycasting (`pointerToWorld.ts`)

Helper functions for tools to resolve cursor → 3D hit.

### raycastSurface() (line 22–63)
- Raycast against worldRoot children (SceneObject meshes) + optionally plane visuals
- Skip objects tagged `userData.toolRaycast === 'skip'` (annotations, gizmos, previews)
- Return `SurfaceHit`: point, normal (world-space), object, sceneObjectId, distance

### raycastAnnotations() (line 100–109)
- Raycast active stage's annotation layer
- Used to check if cursor hits annotation visuals before selecting objects

### projectOnViewPlane() (line 70–93)
- Fallback when cursor misses all geometry
- Project ray onto a camera-facing plane at `referencePoint` (or 1 unit in front of camera)
- Used by tools that need a position even when off-mesh

---

## Selection System (inferred from references)

### SceneObjectSelection (`SceneObjectSelection.ts`)
- Holds currently-selected SceneObject ID
- `select(id)` updates, emits `changed` event
- `refresh()` called by BooleanTool after geometry changes (recomputes highlight)
- EventBus: `changed`

### AnnotationSelection (via AnnotationRegistry)
- Single selected annotation ID
- Managed by AnnotationRegistry.select()
- Visual highlight applied via Annotation.setSelected()

---

## Event Bus Pattern

EventBus is a simple typed pub/sub used throughout:

```typescript
class EventBus<Events> {
  on<K extends keyof Events>(event: K, handler: (data: Events[K]) => void): () => void
  emit<K extends keyof Events>(event: K, data: Events[K]): void
  clear(): void
}
```

**Key event types**:
- `ToolEvents`: draftStart, draftCancel, draftFinalize, toolChange
- `AnnotationRegistryEvents`: added, removed, changed, selected, cleared
- `PlaneRegistryEvents`: same as above
- `ViewerEvents` (central): stageChange, stagesChanged, stageMembersChanged, cameraModeChange
- `TransformToolEvents`: modeChange, spaceChange, readout, attached, pivotChange

---

## Mesh & Material Management

**SceneObject** (SceneObject.ts, lines 35–120):
- Wraps a THREE.Mesh with metadata: id, fileName, source (loaded/primitive/derived), stageId, collectionId
- `replaceGeometry()`: Swap geometry (used by BooleanTool)
- Properties: visible, opacity, color, materialPreset, density
- All mutations call `onMutate()` → registry → UI updates

**Material Presets** (referenced, not fully read):
- Default, metallic, rubber, custom
- Density slider (0..1) controls roughness/metalness when preset='custom'

---

## Data Serialization & Persistence

- **Plane**: SerializedPlane with point, normal, size, visible
- **Section**: SectionInit captures id, stageId, planeId, side, scope, offset, enabled
- **Stage**: Serialize returns id, label, protected, members array
- **Annotation**: SerializedAnnotation with id, kind, stageId, label, createdAt, points array, extras object
- **SceneObject**: Minimal (managed by loader; no explicit serialization shown)

---

## File Organization Summary

| Directory | Purpose |
|-----------|---------|
| `src/viewer/tools/` | Tool implementations + ToolManager |
| `src/viewer/geometry/` | Plane, PlaneRegistry, PlaneFactory, PlaneVisual, planeMath |
| `src/viewer/annotations/` | Annotation base + registry, control points, handles, primitives |
| `src/viewer/annotations/kinds/` | DistanceAnnotation, AngleAnnotation, SplineAnnotation, NoteAnnotation |
| `src/viewer/stages/` | Stage, StageRegistry, StageAnimator, StageMember, stageMath |
| `src/viewer/sections/` | Section, SectionRegistry, SectionCapManager |
| `src/viewer/csg/` | CSGService, csg.worker.ts (worker thread), csgApi (contracts) |
| `src/viewer/history/` | UndoStack |
| `src/viewer/scene/` | SceneObject, SceneObjectRegistry |
| `src/viewer/selection/` | SceneObjectSelection, SelectionHighlight |
| `src/viewer/primitives/` | PrimitiveDefs, PrimitiveFactory, PrimitiveSceneObject, PrimitiveKind |

---

## Design Patterns & Principles

1. **Registry Pattern**: All persistent collections (Annotations, Planes, Sections, SceneObjects, Stages) expose the same CRUD + EventBus interface
2. **Tool Context Injection**: Every tool receives a frozen context dict with all dependencies — no global singletons
3. **Undo as First-Class**: All mutations wrapped in `Command` objects; undo/redo is composable and tool-agnostic
4. **Stage-as-Configuration**: Stages don't own meshes; they own transform + visibility configs. Switching applies the config to the shared worldRoot
5. **Worker Offload**: CSG ops (heavy geometry processing) run in a dedicated worker with timeout protection
6. **Hierarchical Selection**: Annotation → Plane → Mesh precedence respects clinical intent (reference objects don't occlude anatomy)
7. **EventBus Everywhere**: Decouples UI from engine; React layer subscribes to registry events
8. **Continuous Render Holds**: Animations and drags acquire continuous rendering so they don't stutter or tear

---

## Key Algorithms

- **Mirror reflection**: `reflectionMatrix()` computes M = T(p) · (I − 2nn^T) · T(−p)
- **Stage interpolation**: `easeInOutCubic()` easing, per-object `lerp()`/`slerp()` between stage members
- **Plane math**: Cross product for normal, centroid for point, distance for sizing
- **Pivot transform**: Temporary anchor group reparents mesh so gizmo orbits a custom point
- **Raycasting**: Capture-phase DOM events allow annotation/plane/mesh hit testing with selection precedence
- **Section clipping**: Material.clippingPlanes array controls GPU fragment discard (ONE plane per section, not 2)


**Key files:** src/viewer/tools/Tool.ts, src/viewer/tools/ToolManager.ts, src/viewer/tools/MeasurementTool.ts, src/viewer/tools/DistanceTool.ts, src/viewer/tools/AngleTool.ts, src/viewer/tools/TransformTool.ts, src/viewer/tools/PlaneTool.ts, src/viewer/tools/BooleanTool.ts, src/viewer/tools/pointerToWorld.ts, src/viewer/annotations/Annotation.ts, src/viewer/annotations/AnnotationRegistry.ts, src/viewer/annotations/kinds/DistanceAnnotation.ts, src/viewer/geometry/Plane.ts, src/viewer/geometry/PlaneRegistry.ts, src/viewer/geometry/PlaneVisual.ts, src/viewer/geometry/planeMath.ts, src/viewer/sections/Section.ts, src/viewer/stages/Stage.ts, src/viewer/stages/StageRegistry.ts, src/viewer/stages/StageAnimator.ts, src/viewer/stages/stageMath.ts, src/viewer/csg/CSGService.ts, src/viewer/csg/csgApi.ts, src/viewer/history/UndoStack.ts, src/viewer/scene/SceneObject.ts

**Unknowns:** - Worker thread implementation details (three-bvh-csg library integration) in csg.worker.ts
- Annotation handle drag mechanics (ControlPoint, HandleDragController) — not fully explored
- Annotation kind details (SplineAnnotation, NoteAnnotation, AngleAnnotation visualization)
- Section cap rendering (mentioned as out of scope for v1 but infrastructure may exist)
- Primitive generation (PrimitiveFactory, PrimitiveKind) — used by BooleanTool but not detailed
- Material preset system (MATERIAL_PRESETS, applyMaterialPreset, applyDensity)
- CSS2DRenderer integration for annotation labels (position + visibility handling)
- Three.js TransformControls specifics (custom pivot implementation may need deeper integration)
- Serialization format and persistence layer (where Stage/Annotation/Plane data is stored)

---

## Subsystem: Reports subsystem + storage (key: reports)

# Reports Subsystem & Client-Side Storage Architecture

## Overview
The 3D Viewer's Reports subsystem is a complete, client-side-first architecture for managing medical documents (PDFs, PowerPoint presentations, images) attached to surgical cases. It uses **IndexedDB for persistent storage**, with an abstraction layer designed to swap in a server-backed API client when the backend is ready.

---

## Core Architecture

### 1. ReportClient Abstraction (src/reports/ReportClient.ts)

The `ReportClient` interface (lines 10–25) defines the contract that all implementations must follow:

```typescript
interface ReportClient {
  list(caseId: string): Promise<Report[]>;
  get(caseId: string, reportId: string): Promise<Report | null>;
  upload(input: { file: File; caseId: string; onProgress?; signal? }): Promise<Report>;
  delete(caseId: string, reportId: string): Promise<void>;
  retry(caseId: string, reportId: string): Promise<Report>;
}
```

**Key design points:**
- The abstraction is **one-to-one with the spec's REST routes** (as noted in lines 4–8), so a future `ApiReportClient` (calling a real backend) can swap in without UI changes
- Methods operate on `caseId` (a case grouping key) + report identifiers
- `upload()` supports progress callbacks and cancellation via `AbortSignal`
- The interface deliberately hides implementation details of where the file bytes live

**Future backend integration point:** Replace `LocalReportClient` with `ApiReportClient` that calls REST endpoints (e.g., `POST /cases/{caseId}/reports/upload`). The rest of the frontend won't know the difference.

---

### 2. LocalReportClient Implementation (src/reports/LocalReportClient.ts)

Full IndexedDB-backed implementation (lines 1–262):

#### Database Schema (lines 12–34)
```typescript
const DB_NAME = 'orthoplan-reports';
const DB_VERSION = 1;
const STORE = 'reports';

interface StoredReport {
  meta: Omit<Report, 'thumbnailUrl' | 'viewerUrl' | 'downloadUrl'>;
  originalBlob: Blob;
  thumbnailBlob: Blob | null;
}
```

- Database initialized with `openDB` from the `idb` library (line 1)
- Single object store `'reports'` keyed by `meta.id`
- Index on `'byCase'` (line 29) enables fast listing by `caseId`
- **Object URLs are **not** stored** — generated on-the-fly via `URL.createObjectURL()` to keep IndexedDB lean
- The client maintains a `liveUrls` Map (lines 43–47) to cache and revoke object URLs

#### Core Methods

**`list(caseId)`** (lines 49–62):
- Fetches all reports for a case using the `byCase` index
- Sorts descending by `createdAt` (most recent first)
- Attaches object URLs to each report via `attachUrls()`

**`upload(input)`** (lines 71–159):
1. **Validation** (lines 78–81): File type/size check via `validateReportFile()`
2. **Fake progress curve** (lines 88–93): Yields to browser paint to show UX feedback (IDB is synchronous)
3. **Thumbnail generation** (lines 97–123):
   - **PDF**: Renders first page via `pdfThumbnailFromBlob()` → extracts page count
   - **Image**: Crops/scales via `imageThumbnailFromBlob()`
   - **PPT/PPTX**: Generates placeholder thumbnail (lines 114); marks `viewerAvailable = false` (line 115)
   - **On error**: Sets `status: 'failed'` with error message (lines 119–123)
4. **Store to IndexedDB** (lines 147–148)
5. **Return with object URLs attached** (line 152)

**Key PPT/PPTX handling** (lines 113–118):
- No in-browser conversion—PPTX reader extracts metadata but can't render slides
- `viewerUrl` is set to `null` (line 156), `status` stays `'ready'` so the card is selectable
- When opened, user sees a preview of embedded media or download fallback

**`delete(reportId)`** (lines 161–165):
- Removes from IndexedDB and revokes all object URLs via `revokeUrls()`

**`retry(reportId)`** (lines 167–210):
- Re-runs thumbnail generation for failed reports
- Useful if the PDF parsing timed out initially

**`attachUrls(row)`** (lines 212–234):
- Creates `URL.createObjectURL()` for thumbnail, viewer (PDF/image only, not PPT), and download Blob
- Caches URLs in `liveUrls` so React's key identity stays stable across renders
- For PDF/image: `viewerUrl` = the original file (line 223)
- For PPT: `viewerUrl` stays `null` (line 222)

**`dispose()`** (lines 245–248):
- Revokes all live object URLs (called on app teardown to prevent memory leaks)

---

### 3. Report Data Model (src/reports/types.ts)

```typescript
type ReportKind = 'ppt' | 'pdf' | 'image';
type ReportStatus = 'queued' | 'uploading' | 'converting' | 'ready' | 'failed';

interface Report {
  id: string;                      // nanoid(12)
  caseId: string;                  // Case grouping key
  fileName: string;
  kind: ReportKind;                // Determined by file extension
  mimeType: string;
  sizeBytes: number;
  status: ReportStatus;            // State machine
  thumbnailUrl: string | null;     // Object URL (null until ready)
  viewerUrl: string | null;        // Object URL for PDF/image (null for PPT)
  downloadUrl: string | null;      // Object URL (always available)
  pageCount: number | null;        // Only for PDF
  createdAt: string;               // ISO 8601
  errorMessage: string | null;     // Only when status === 'failed'
}
```

**Status flow:**
- `'queued'` → `'uploading'` (fake, 0–50% progress)
- `'uploading'` → `'converting'` (50–85%, thumbnail gen)
- `'converting'` → `'ready'` OR `'failed'` (error in thumbnail gen)

**Case relationship:**
- `caseId` links reports to a surgical case (e.g., extracted from route `/case/:id` in ReportsProvider, line 45)
- All CRUD operations are scoped to case

---

### 4. ReportRegistry (src/reports/ReportRegistry.ts)

In-memory event-emitting cache (lines 1–70):

```typescript
interface ReportRegistryEvents {
  added: { report: Report };
  removed: { id: string };
  changed: { id: string };
  cleared: void;
}

class ReportRegistry {
  readonly bus = new EventBus<ReportRegistryEvents>();
  private byId = new Map<string, Report>();
  
  list(): Report[];
  get(id: string): Report | undefined;
  add(report: Report): void;
  update(id: string, patch: Partial<Report>): void;
  remove(id: string): void;
  setAll(reports: Report[]): void;  // Bulk replace on case switch
}
```

**Purpose:**
- Mirrors the `SceneObjectRegistry` pattern used elsewhere in the app
- Emits events so React components can subscribe and re-render
- Keeps the currently-loaded-case's reports in memory (not persisted to IDB, which holds all cases)
- `setAll()` (lines 52–58) is called when a case is loaded or switched to bulk-replace the cache

**Event subscribers:** React hooks like `useReports()` subscribe via `registry.bus.on()`

---

## File Validation & Upload Pipeline

### File Validation (src/reports/fileValidation.ts)

**Supported types** (lines 3–13):
- Extensions: `.ppt`, `.pptx`, `.pdf`, `.jpg`, `.jpeg`, `.png`
- MIME types: included in `SUPPORTED_REPORT_ACCEPT` for the file input `accept` attribute
- Max size: **100 MB** (line 15)

**Detection functions:**
- `detectReportExt(fileName)` (lines 19–26): Parses extension
- `detectReportKind(fileName, mimeType?)` (lines 28–44): Maps extension → kind (`'pdf'`, `'ppt'`, `'image'`)
- `validateReportFile(file)` (lines 50–82): Full validation (ext, kind, size, empty)
- `filterSupportedReportFiles(files)` (lines 84–91): Utility to filter unsupported files before processing

**Utility formatters:**
- `formatBytes()` (lines 93–98): Converts to readable size (e.g., "2.5 MB")
- `formatRelativeTime()` (lines 100–115): Converts ISO timestamp to "5 min ago"

---

### Upload Pipeline (src/reports/uploadPipeline.ts)

Concurrent-limited uploader (lines 1–90):

```typescript
interface UploadHandle {
  fileName: string;
  reportId: string | null;        // Set after client.upload() completes
  promise: Promise<Report>;
  cancel: () => void;
  onProgress: (fn: (pct: 0..1) => void) => (() => void);
}

class UploadPipeline {
  constructor(
    private client: ReportClient,
    private registry: ReportRegistry,
    private parallelism: number = 2,
  ) {}
  
  start(input: { file: File; caseId: string }): UploadHandle
}
```

**Parallelism control** (lines 20–28):
- Limits concurrent uploads to `parallelism` (default 2)
- Uses a queue + active counter to rate-limit
- Example: 5 files with parallelism=2 runs 2 in parallel, queues 3, dequeues as slots free

**`start()` workflow** (lines 30–88):
1. Creates an `AbortController` for cancellation
2. Sets up progress emitter with subscriber callbacks (lines 33–38)
3. Immediately validates the file (line 51)
4. Calls `client.upload()` with progress callback and abort signal (line 58)
5. **Registers the report** with the registry on success (line 65)
6. Dequeues the next pending upload (lines 68–70)

**Progress** (0..1):
- Emitted to all subscribers via `onProgress()` callback
- Multiple subscribers can be registered per upload (e.g., UI progress bar, upload store)

---

## Thumbnail Generation (src/reports/thumbnails.ts)

### PDF Thumbnails (lines 13–39)
- Uses **react-pdf**'s PDF.js worker (already configured in `main.tsx`)
- Renders first page to canvas at max 480×360px
- Exports as JPEG at 0.82 quality
- Returns page count

### Image Thumbnails (lines 45–69)
- Uses `createImageBitmap()` with `imageOrientation: 'from-image'` to handle EXIF rotation
- Scales to max 480×360 with aspect ratio preserved
- Renders to dark background (0a0c10) with `drawImage()`
- Exports as JPEG

### PPT Placeholder (lines 75–109)
- Generates a synthetic thumbnail (no actual rendering)
- Gradient background, large bold "PPT" label, "Preview not available locally" subtitle
- Uses the same 480×360 canvas and JPEG encoding

**Utility:**
- `canvasToBlob()` (lines 111–122): Promise wrapper for `canvas.toBlob()`
- `dataURLToBlob()` (lines 124–131): Converts data URL back to Blob for storage

---

## PPTX Reader (src/reports/pptxReader.ts)

Low-level ZIP parser for PowerPoint files (lines 1–240):

### Structure
A PPTX is a ZIP archive. The reader extracts two things:

**1. Cover thumbnail** (lines 72–86):
- PowerPoint stores a slide-1 thumbnail at `docProps/thumbnail.{jpeg,jpg,png}`
- Parsed and added to preview as the first "slide"

**2. Embedded media** (lines 88–107):
- Finds all images in `ppt/media/` (JPG, PNG, GIF, BMP)
- Natural-sorts by filename (e.g., "image2" before "image10")
- Creates object URLs for each

### Export
```typescript
interface PptxPreview {
  cover: PptxAsset | null;
  media: PptxAsset[];
  dispose: () => void;  // Revokes all object URLs
}

interface PptxAsset {
  path: string;         // e.g., "ppt/media/image2.jpg"
  url: string;          // Object URL
  mime: string;
}
```

### ZIP Parsing (lines 119–201)
- **Locates End-of-Central-Directory record** (lines 121–134) by scanning backwards from EOF
- **Reads central directory** (lines 136–163) to enumerate all entries
- **Extracts individual entries** (lines 166–201):
  - **Method 0 (stored)**: Takes bytes as-is
  - **Method 8 (DEFLATE)**: Uses browser-native `DecompressionStream('deflate-raw')` (no external dependency)
  - Unknown methods skipped
- **Blob ownership** (lines 205–209): Each blob gets a fresh `ArrayBuffer` slice so the original PPTX can be GC'd

**Use case:** `PptReportViewer` (lines 23–172 in viewer) calls `readPptxPreview()` to load the PPTX, then navigates through the cover + media images as a slideshow.

---

## React Integration

### ReportsProvider Context (src/app/ReportsProvider.tsx)

Establishes the Reports subsystem for the entire case tab:

```typescript
interface ReportsContextValue {
  client: ReportClient;           // LocalReportClient instance
  registry: ReportRegistry;        // Case-specific in-memory cache
  pipeline: UploadPipeline;        // Concurrent uploader
  caseId: string;                  // Extracted from route
  loading: boolean;                // While list() runs
}
```

**Initialization** (lines 43–59):
- Extracts `caseId` from route param `/case/:id` (line 45, defaults to `'demo'`)
- Creates singleton instances per mount (useRef to avoid recreation on re-renders)
- All three instances share the same `client` and `registry` references

**Bulk load on mount / case change** (lines 63–88):
- Calls `client.list(caseId)` to fetch all reports for the case
- Populates registry via `registry.setAll()`
- Sets loading state

**Cleanup** (lines 91–96):
- On unmount, calls `client.dispose()` and `registry.dispose()` to revoke object URLs

**Context consumers:** Components call `useReportsContext()` to access the client, registry, or pipeline.

### useReports Hook (src/reports/react/useReports.ts)

```typescript
export function useReports(registry: ReportRegistry | null): Report[]
```

- Subscribes to `registry.bus` events (added, removed, changed, cleared)
- Returns current list (sorted, most recent first)
- Unsubscribes on unmount

**Usage:** Gallery components use this to re-render when reports change.

### useReportUpload Hooks (src/reports/react/useReportUpload.ts)

**useReportUploads()** (lines 53–66):
- Returns current upload progress entries (locally-scoped UI state via Zustand)
- Used by `ReportUploadProgress` to show the bottom progress strip

**useReportUploader(pipeline, caseId)** (lines 77–146):
1. Filters supported file types (toasts on rejected)
2. Validates size/empty (toasts on invalid)
3. Pushes rows into the Zustand store
4. Runs through the pipeline
5. Patches store on progress updates (0.5 → "uploading", >0.5 → "converting")
6. On success/failure, patches final status and error message

**useAutoClearUploads()** (lines 149–171):
- Watches the upload store
- 3 seconds after all uploads complete, auto-clears the list
- Used by `ReportUploadProgress` to auto-hide the strip

**useReportDrop()** (src/app/ReportsProvider.tsx, lines 118–158):
- Convenience hook in the provider; drops a list of files directly into the pipeline
- Same validation + toasting as `useReportUploader()`
- Used by `ReportDropZone` for drag-and-drop

---

## UI Components

### ReportGallery & ReportCard (src/components/reports/)

**ReportGallery** (src/components/reports/ReportGallery.tsx, lines 1–31):
- Grid layout of `ReportCard` instances
- Passes handlers for open, delete, retry

**ReportCard** (src/components/reports/ReportCard.tsx, lines 1–200):
- Displays thumbnail (or placeholder icon if null)
- Shows kind badge, page count (for PDF), file size, relative timestamp
- Three-dot menu: Open, Download, Retry (if failed), Delete
- Delete confirmation overlay
- Keyboard-accessible (Enter/Space to open)
- Click to open → `onOpen(report)` (line 49)

**Status visualization:**
- Only non-ready reports show a status badge (line 160)
- Failed reports show error message (lines 162–166)

### ReportDropZone (src/components/reports/ReportDropZone.tsx)

Two variants:
- **full**: Empty-state hero (when gallery is empty)
- **compact**: Thin band at bottom (when gallery has items)

Features:
- Click to pick or drag-and-drop
- Filters to file input with `accept={SUPPORTED_REPORT_ACCEPT}`
- Visual feedback on drag-over

### ReportStatusBadge (src/components/reports/ReportStatusBadge.tsx)

Shows status label + progress bar for 'uploading'. Compact variant for progress strip.

### ReportUploadProgress (src/components/reports/ReportUploadProgress.tsx)

Bottom-of-tab progress strip:
- Auto-shows when uploads start
- Shows per-file rows with cancel (X) button
- Collapse/expand toggle
- Auto-hides 3s after all uploads complete

---

## Viewer Components (src/components/reports/viewer/)

### ReportViewer (src/components/reports/viewer/ReportViewer.tsx)

Modal dialog wrapper. Delegates to kind-specific viewers:

**PDF viewer** (lines 260–266):
- Uses `PdfReportViewer`
- Keyboard shortcuts: ← → for navigation, +/- for zoom, 0 to reset
- Page input field to jump to page
- Zoom controls (−, readout, +)
- Fullscreen button, download button

**Image viewer** (lines 254–259):
- Uses `ImageReportViewer`
- Includes zoom controls (same as PDF)

**PPT viewer** (lines 268–285):
- Uses `PptReportViewer`
- Fallback message if blob expired

**Shared controls:**
- Fullscreen toggle (line 225–241)
- Download original (lines 215–224)
- Close button (line 242–250)

### PdfReportViewer (src/components/reports/viewer/PdfReportViewer.tsx)

Uses **react-pdf** + **pdfjs** (lines 1–95):

- Single-page rendering (all pages at once kills perf on 50+ slide decks)
- Fit-width behavior with `ResizeObserver` (lines 35–44)
- Supports zoom scaling on top of fit-width (line 76)
- Text layer + annotation layer disabled (line 79)
- Error states for loading/rendering failures

### ImageReportViewer (src/components/reports/viewer/ImageReportViewer.tsx)

Uses **react-zoom-pan-pinch** (lines 1–35):
- Pan, zoom, double-click-to-toggle
- Supports wheel + pinch gestures

### PptReportViewer (src/components/reports/viewer/PptReportViewer.tsx)

Best-effort preview for PowerPoint:

**For `.pptx`** (lines 45–72):
1. Fetches the object URL as `ArrayBuffer`
2. Calls `readPptxPreview()` to extract cover + media
3. Displays as a slideshow (arrow keys or nav buttons)
4. Shows index (e.g., "3 / 15")
5. Dispose cleanup revokes object URLs

**For `.ppt` (legacy)** (lines 36–43):
- Binary OLE format, can't parse in browser
- Shows fallback message + download button

**Error handling** (lines 58–64):
- Handles ZIP parse failures, missing content
- User sees either a helpful message or download fallback

---

## Data Flow Example: User Uploads a PDF

1. **User drag-drops** → `ReportDropZone.onDrop()` calls `onFiles(fileList)`
2. **ReportUploadProgress** (subscribed to `useReportUploads()` store) renders a new row
3. **useReportUploader()** validates file, creates `UploadProgressEntry`, pushes to Zustand store
4. **UploadPipeline.start()** queues the upload (or runs immediately if slot free)
5. **LocalReportClient.upload()** runs:
   - Validates → true
   - Fakes 0→50% progress via `yieldToPaint()`
   - Calls `pdfThumbnailFromBlob()` → renders first page, extracts page count
   - Stores to IndexedDB
   - Fakes 85→100% progress
6. **Pipeline emits progress** → UI updates the progress bar
7. **Registry receives report** via `pipeline.add(report)` → `registry.add(report)` emits 'added'
8. **ReportGallery** (subscribed to `useReports()`) re-renders, shows new card with thumbnail
9. **User clicks card** → opens `ReportViewer` modal
10. **PdfReportViewer** loads the `viewerUrl` object URL, renders via react-pdf

---

## Storage & Lifecycle

### IndexedDB (`orthoplan-reports`)

- **Per-case data**: All reports across all cases stored in a single IDB instance
- **Quota**: Subject to browser storage limits (typically 50 MB+ per origin)
- **Persistence**: Survives page reload, browser restart (unless user clears storage)
- **No sync**: LocalReportClient is read-only storage; no background sync to a server

### Object URLs

- **Created**: `URL.createObjectURL(blob)` when a report is attached (LocalReportClient.attachUrls)
- **Cached**: Stored in `liveUrls` Map to keep React keys stable
- **Revoked**: On delete or app unmount (LocalReportClient.dispose)
- **Lifetime**: Tied to browser session; expires on page reload

### File Blobs

- **Original**: Stored directly in IndexedDB as `StoredReport.originalBlob`
- **Thumbnail**: Stored as `StoredReport.thumbnailBlob` (null for PPT)
- **Size**: 100 MB max per file; IDB quota is typical 50 MB, so users can store a few reports before hitting quota

---

## Future Backend Integration

When the backend is ready, implement `ApiReportClient`:

```typescript
export class ApiReportClient implements ReportClient {
  constructor(private baseUrl: string, private caseId: string) {}
  
  async list(caseId: string): Promise<Report[]> {
    const res = await fetch(`${this.baseUrl}/cases/${caseId}/reports`);
    return res.json();
  }
  
  async upload(input: { file, caseId, onProgress?, signal? }): Promise<Report> {
    const formData = new FormData();
    formData.append('file', input.file);
    const res = await fetch(`${this.baseUrl}/cases/${input.caseId}/reports/upload`, {
      method: 'POST',
      body: formData,
      signal: input.signal,
    });
    // Listen to response streaming for progress
    // or use XMLHttpRequest.upload for native progress events
    return res.json();
  }
  
  async delete(caseId: string, reportId: string): Promise<void> {
    await fetch(`${this.baseUrl}/cases/${caseId}/reports/${reportId}`, {
      method: 'DELETE',
    });
  }
  
  async retry(caseId: string, reportId: string): Promise<Report> {
    const res = await fetch(`${this.baseUrl}/cases/${caseId}/reports/${reportId}/retry`, {
      method: 'POST',
    });
    return res.json();
  }
}
```

**Swap location**: ReportsProvider (line 50), change `new LocalReportClient()` to `new ApiReportClient(baseUrl, caseId)`.

---

## Edge Cases & Constraints

1. **PPT preview unavailable locally**: PPTX reader extracts only thumbnails + embedded media, not rendered slides. User must download to open in PowerPoint. (LocalReportClient.upload, lines 113–118)

2. **No real async progress**: IndexedDB is synchronous, so `LocalReportClient` fakes a progress curve via `yieldToPaint()` (line 90). Real backend would stream chunked uploads.

3. **Object URLs expire on reload**: Re-opening the gallery after a page reload triggers `client.list()` to repopulate the registry and re-attach fresh object URLs.

4. **No conflict resolution**: If two tabs are open on the same case, one tab's deletion is not synced to the other. App assumes single-tab usage per case.

5. **Thumbnail generation errors**: If PDF parsing fails (e.g., corrupt file), the upload continues with `status: 'failed'` and an error message. User can retry from the card's menu.

6. **Large file handling**: No streaming upload for large files on LocalReportClient. Browser must load entire file into memory. Backend can add chunked upload.

7. **Case scoping**: `caseId` is the only scope mechanism. All CRUD is case-specific; switching cases clears the registry and loads a fresh set of reports.



**Key files:** src/reports/types.ts, src/reports/ReportClient.ts, src/reports/LocalReportClient.ts, src/reports/ReportRegistry.ts, src/reports/fileValidation.ts, src/reports/thumbnails.ts, src/reports/uploadPipeline.ts, src/reports/pptxReader.ts, src/reports/react/useReports.ts, src/reports/react/useReportUpload.ts, src/app/ReportsProvider.tsx, src/components/reports/ReportCard.tsx, src/components/reports/ReportGallery.tsx, src/components/reports/ReportDropZone.tsx, src/components/reports/ReportUploadProgress.tsx, src/components/reports/ReportStatusBadge.tsx, src/components/reports/viewer/ReportViewer.tsx, src/components/reports/viewer/PdfReportViewer.tsx, src/components/reports/viewer/ImageReportViewer.tsx, src/components/reports/viewer/PptReportViewer.tsx

**Unknowns:** - Does the backend API spec for Reports endpoints exist yet? (POST /cases/{caseId}/reports/upload, GET /cases/{caseId}/reports, etc.)
- What is the target IDB storage quota? App assumes 50 MB but should confirm against actual quota policy.
- Is multi-tab sync (same case open in two tabs) a requirement? Currently, one tab's deletion won't sync to the other.
- Will PPTX rendering require a backend service? (e.g., LibreOffice server) or will client-side extraction of media remain the UX?
- Are there accessibility compliance requirements for the viewers? (WCAG AAA? alt text strategy for slide images?)
- Is there a policy for quarantining or validating report file contents (e.g., malware scanning)?

---

## Subsystem: Serialization, export, sharing, approval/review workflow (key: serialization-workflow)

# 3D Viewer: Serialization, Export, Case Sharing & Clinical Approval Workflow

## Plan Serialization (planSerializer.ts)

### Format & Versioning

**PLAN_VERSION = '1.0'** (src/serialization/planSerializer.ts:24)

The SavedPlanFile interface (lines 30-52) defines the complete serialization schema:
- **version**: "1.0" — forward-compatible, allows graceful degradation for older clients
- **app**: "orthoplan-3d-viewer" — app identifier for format validation
- **createdAt**: ISO 8601 timestamp
- **ui**: Captures viewport state:
  - **activeStageId**: Which stage is currently displayed
  - **camera** (optional, forward-compatible): Camera pose (mode, position, target, up, orthoHalfHeight) — added post-v1.0. Fallback: fitToActiveStage on load (line 496)

### Scene Content Serialization

**Stages** (SavedStage, lines 64-77):
- Protected flag (preOp/postOp cannot be deleted)
- Display order for UI ordering
- Members array: objectId, visibility, per-stage transform (position, quaternion, scale)

**Collections** (SavedCollection, lines 79-85):
- Metadata only (name, stageId, visibility order) — objects list collections by ID
- Used for hierarchical grouping in the outliner

**SceneObjects** (SavedSceneObject, lines 87-119):
- Geometry baked to Base64:
  - **positions**: Float32Array → Base64 (bufferToBase64, line 145-157)
  - **normals**: Optional Float32Array → Base64
  - **indices**: Uint32Array → Base64 (or Uint16Array stored as Uint32 for portability, line 113 comment)
  - **boundingBox**: {min, max} as [x,y,z] triplets
- Transform: position, quaternion, scale (local transform at save time)
- Metadata: fileName, ext, triangleCount, color (hex), preset (material), density, visible, opacity
- Source tracking: 'loaded' | 'primitive' | 'derived' (distinguishes imported models from generated geometry)

**Planes** (SavedPlane, lines 121-129):
- Geometric: point, normal (unit vector), size (visual quad dimension)
- label, visible

**Sections** (SavedSection, lines 131-139):
- Linked to plane (planeId), side ('positive' | 'negative'), offset (clipping distance)
- scope: 'stage' (whole stage) or { objectIds } (selective object clipping)
- enabled flag

**Annotations** (line 51):
- SerializedAnnotation: distance, angle, spline, note3d
- Each kind has specific serialization (lines 657-716 restore logic reveals schemas):
  - Distance: 2 points
  - Angle: 3 points
  - Spline: 2+ points + closed flag
  - Note3D: pin point + optional bubble anchor + text in extras

### Load/Save Flow

**buildPlanSnapshot** (lines 185-204):
- Atomically captures manager state + collections into SavedPlanFile
- No versioning negotiation — all v1.0

**downloadPlanFile** (lines 331-343):
- JSON → Blob → downloadAttribute trigger
- Filename: `orthoplan-${shortDate()}.json` where shortDate normalizes ISO to `YYYY-MM-DD-HH-MM-SS` format

**loadPlanFromText** (lines 366-509):
- Validation: JSON parse → app identifier check → version match
- Teardown: Clears annotations, sections, planes, objects; removes non-protected stages
- Ordered restore:
  1. Stages (order-aware reorder via manager.stages.reorder, lines 421-426)
  2. Collections (replaceAll store method, line 430)
  3. SceneObjects (restoreSceneObject, lines 434-449, with per-stage transform application lines 579-591)
  4. Planes (restorePlane, lines 453-459)
  5. Sections (restoreSection, lines 463-469)
  6. Annotations (restoreAnnotation, lines 473-480, dispatches by kind lines 657-718)
  7. Camera (restore saved pose or fitToActiveStage fallback, lines 492-497)
- Progress callbacks (onProgress) for loader UI

**LoadResult** (lines 353-364):
- ok: boolean
- error: string | undefined
- counts: { objects, planes, sections, stages, annotations } — displayed in confirmation toast

### Geometry Restoration Details

**restoreSceneObject** (lines 519-603):
- Base64 → Float32Array/Uint32Array via base64ToFloat32/base64ToUint32 (lines 159-179)
- buildMeshFromPayload (viewer loaders) reconstructs THREE.Mesh from geometry payload
- Applies saved transform (position, quaternion, scale set via fromArray, lines 548-550)
- matrixAutoUpdate = false + updateMatrix() for manual control (lines 551-552)
- Determines stage memberships by scanning saved stages (lines 571-577): only adds to stages that actually reference it
- Per-stage member updates: visibility + per-stage transforms (lines 580-591)
- Restores UI properties: opacity, visibility, custom density (lines 593-598)
- Re-applies active stage config to force saved pose (line 602)

---

## STL Export (stlExporter.ts)

### Geometry Export

**sceneObjectToStl** (lines 17-26):
- Bakes object's current **world matrix** into vertices (bakeGeometryToWorld, lines 72-77)
- THREE's STLExporter parses baked geometry with binary flag
- Returns ArrayBuffer (sliced from DataView for caller safety)
- **Key domain concept**: Exported files reflect the **planning pose** (after Transform/Mirror tools), not original file coordinates — surgeons expect this for downstream CAD/3D printing

**planeToStl** (lines 32-65):
- Creates triangulated quad (6 vertices, 2 triangles) sized to plane.size
- Positions on XY unit plane, then applies **plane's quaternion** to align normal
- Translates to plane.point
- Exports as reference geometry (useful for handing to external CAD tools)

**bakeGeometryToWorld** (lines 72-77):
- Clones geometry, applies mesh.matrixWorld in-place
- Normals are implicitly recomputed by THREE during applyMatrix4

**safeStlFilename** (lines 84-88):
- Removes filesystem-illegal characters (\ / : * ? " < > |) → underscore
- Removes file extension (stl|obj|3mf|ply|gltf|glb|json)
- Trims & normalizes whitespace
- Returns `${cleaned}.stl` or `object.stl` fallback

---

## ZIP Packaging (zipWriter.ts)

### Stored-Mode ZIP Format

**packZip** (lines 75-165):
- Creates PKWARE-compliant ZIP with no compression ("stored" mode = copy verbatim)
- Rationale: STL already binary, compression shaves ~1%, not worth ~30KB compression library + worker overhead
- All entries inherit current timestamp

**ZipEntry structure** (lines 14-26):
- nameBytes: UTF-8 filename
- data: Uint8Array contents
- crc: CRC-32 checksum
- dosDate, dosTime: Modification timestamp (DOS format for ZIP compatibility)
- localHeaderOffset: Used to build central directory

**Binary structure**:
1. Local file headers + file data (30 bytes header + nameBytes + data per entry)
2. Central directory (46 bytes per entry + nameBytes)
3. End-of-central-directory record (22 bytes)

**downloadBlob** (lines 168-177):
- createObjectURL → <a> element trigger → revoke on timeout

### Export Dialog Integration (ExportDialog.tsx)

**buildSections** (lines 345-397):
- Groups SceneObjects by source:
  - 'loaded': Imported models (STL, OBJ, 3MF) → "Imported models" section, folder="imported"
  - 'derived': Boolean/Mirror/Cut results → "Derived geometry" section, folder="derived", sublabel shows operation type
  - 'primitive': Procedural geometry → "Primitives" section, folder="primitives"
- Planes → "Planes" section, folder="planes", sublabel shows size in mm

**Export flow** (lines 110-185):
1. User selects items across sections (default: all selected)
2. onExport iterates selected items, calls sceneObjectToStl or planeToStl
3. Deduplicate filenames via claimName (appends (2), (3), ... if collision, lines 116-134)
4. packZip assembles into single file
5. Filename: `3d-surgical-export-${stamp}.zip` where stamp = ISO date with colons/dots removed

---

## Case Sharing (ShareCaseModal.tsx)

### Share Link Generation

**ShareCaseModal** (lines 41-285):
- State: email, expiry (1|7|14|30 days), guestAccess, token, copied flag

**buildShareLink** (lines 35-39):
- Base: `https://3dsurgical.app/share`
- Token: nanoid(16) random string generated on demand (line 79)
- Query params: `?exp=${days}&guest=1` (if guestAccess enabled)
- Full: `https://3dsurgical.app/share/${token}?exp=7&guest=0`

### QR Code

**QRCodeSVG** (lines 241-248, from qrcode.react):
- value: shareLink
- size=140px, level="M" (error correction)
- bgColor="#ffffff", fgColor="#0f1115" (dark on light)
- SVG rendered inline in modal

### Email Invitation

**onSendInvite** (lines 94-106):
- **PLACEHOLDER**: Line 103 toast: `toast.success('Invite queued for ${email}.')`
- Comment (line 103): "Placeholder — production wires to the backend invite endpoint"
- Expects backend POST to mail service once implemented
- No actual HTTP call in current code

### Sharing Model Assessment

**Real vs. Mocked**:
- Link generation: Real (nanoid token, URL construction)
- QR code: Real (library integration)
- Email sending: **Mocked** (placeholder toast only)
- Backend storage of sharing tokens: **Not implemented** (no fetch/API calls)
- Guest access enforcement: **Not implemented** (flag captured but no validation)
- Link expiry enforcement: **Not implemented** (stored as param only)

**Domain insight**: This is a **clinical case sharing feature** aimed at enabling:
- Surgeons to share planning cases with colleagues for review
- Remote collaboration without requiring accounts (guest access)
- Time-limited access (1-30 day expiry) for confidential surgical data
- Audit trail (email recipients logged)

---

## Version Selector (VersionSelector.tsx)

**Current state**: **Placeholder/skeleton** (lines 5-33)
- Dropdown showing "No versions"
- Single menu item: "Save current as version…"
- No actual versioning logic or storage

**Domain implication**: Versioning supports iterative surgical planning — save snapshots as the plan evolves (preOp → intraOp adjustments → postOp review).

---

## Clinical Approval/Review Workflow

### ApproveRejectBar (ApproveRejectBar.tsx)

**Bottom-center action bar** (lines 7-14 comments):
- Two primary workflows:
  1. **Approve** → ApproveCaseDialog
  2. **Reject** → RequestReworkDialog
- Both dialogs manage state locally
- Comment (lines 12-14): "Both dialogs are managed locally; the actual submission is a toast placeholder for now — wiring to a backend / case-status store is a follow-up once the API is defined"

### ApproveCaseDialog (ApproveCaseDialog.tsx)

**Purpose**: Surgeon/reviewer sign-off on surgical plan

**State**:
- reviewed: Checkbox consent flag (lines 13, 82-99)
- comment: Optional text feedback (lines 14, 101-113)

**Approval logic**:
- onConfirm disabled until reviewed checkbox checked (line 128)
- Toast: "Case approved with comment." or "Case approved." (lines 41-45)
- **Backend integration**: **Mocked** (toast only, no API call)

**Domain workflow**:
- Confirms surgeon has verified measurements, implant specs, surgical planning details (lines 95-96)
- Captures approver's notes for audit trail
- Triggers case-status state change to 'approved' (future integration)

### RequestReworkDialog (RequestReworkDialog.tsx)

**Purpose**: Clinical reviewer rejection — request design team rework

**State**:
- details: Textarea for specific change requests (lines 13, 80-93)

**Rework logic**:
- Requires non-empty details (line 34)
- Toast: "Rework requested — the design team will be notified." (line 38)
- **Backend integration**: **Mocked** (toast only, no API call)

**Domain workflow**:
- Sends case back to design team (3D planning software)
- Feedback loop: Clinical review → Design revision → Re-submission
- Tracks rejection reason for audit/compliance

### StatusBar (StatusBar.tsx)

**Regulatory disclaimer** (lines 3-11):
```
"Pending 510K and CE approval. Current use at clinical discretion."
```
- Indicates **regulatory pathway**: FDA 510(K) clearance + CE marking (EU)
- "Current use at clinical discretion" = not yet FDA-cleared; use at physician's discretion
- **Domain**: Surgical 3D planning software subject to medical device regulation

---

## Screenshot Annotation (ScreenshotAnnotateModal.tsx)

**Not directly approval/sharing but supports clinical documentation**:
- Captures viewport screenshot via manager.captureScreenshot() (line 101)
- Annotation tools: Pen, Rectangle, Circle, Text, Eraser (lines 353-387)
- Color picker + size slider (lines 391-419)
- Undo/Redo (lines 423-436)
- Export options:
  - Save PNG (plain screenshot, line 502-506)
  - Save with Annotations (composited, line 507-514)
  - Send to Chat (placeholder, line 515-523)

**Clinical use**: Annotating planning screenshots for surgeon notes, case reports, or teaching presentations

---

## Domain Concepts Extracted

### Clinical/Surgical Domain
1. **Surgical Stage Concept**: preOp (pre-operative) and postOp (post-operative) stages, plus custom intraoperative stages
2. **Planning Artifacts**: Scene objects (anatomy models), planes (reference geometry), sections (clipping/dissection planes), annotations (measurements, distance/angle, notes, splines)
3. **Case Review Workflow**: Design (3D model creation) → Surgeon approval → Design rework loop
4. **Multi-role User Model**: Designers, surgeons, clinicians (different approval authority)
5. **Audit & Compliance**: Timestamps, approval comments, rework requests, regulatory status (510K/CE)
6. **Measurements & Precision**: Distance/angle annotations, bounding boxes, triangle counts — supports surgical planning accuracy
7. **Collaboration**: Case sharing via time-limited links, guest access, email invitations

### Technical Architecture
1. **JSON serialization** v1.0 with forward compatibility (optional camera field)
2. **Binary geometry** (Base64-encoded Float32/Uint32 arrays) embedded in JSON for portability
3. **Stateless export**: World-matrix baking ensures exported STLs reflect planning pose independent of runtime transform state
4. **Stored-mode ZIP** (no compression) for simplicity and compatibility
5. **Placeholder APIs**: Email sending, case-status tracking, version management not yet integrated with backend

---

## Assessment: Real vs. Mocked

| Feature | Status | Evidence |
|---------|--------|----------|
| Plan serialization (load/save) | **Real** | Full bidirectional JSON, geometry restoration, UI state capture |
| STL export | **Real** | Binary export via THREE.STLExporter, world-matrix baking |
| ZIP packaging | **Real** | Full ZIP spec implementation, tested on multiple OSes |
| QR code generation | **Real** | qrcode.react library, SVG rendering |
| Share link construction | **Real** | Hardcoded base URL, token generation |
| Email sending | **Mocked** | Toast-only placeholder, no fetch/API |
| Share link backend | **Mocked** | No storage, no token validation, no expiry enforcement |
| Guest access enforcement | **Mocked** | UI flag captured, no permission logic |
| Approval sign-off | **Mocked** | Dialog captures consent + comment, toast only, no backend |
| Rework request | **Mocked** | Dialog captures details, toast only, no notification |
| Version management | **Mocked** | UI skeleton, no storage or load logic |
| Screenshot annotation export | **Real** | Canvas compositing, PNG export, file download |



**Key files:** src/serialization/planSerializer.ts, src/serialization/stlExporter.ts, src/serialization/zipWriter.ts, src/components/header/ShareCaseModal.tsx, src/components/header/ScreenshotAnnotateModal.tsx, src/components/header/VersionSelector.tsx, src/components/viewport/ApproveCaseDialog.tsx, src/components/viewport/ApproveRejectBar.tsx, src/components/viewport/RequestReworkDialog.tsx, src/components/viewport/StatusBar.tsx, src/components/toolbar/ExportDialog.tsx

**Unknowns:** - What backend API endpoints will receive share tokens, approvals, and rework requests once implemented?
- How will case-status state (pending/approved/rejected/rework) be persisted and synchronized across users?
- What is the specific medical device classification and 510K pathway for this software?
- Are versions stored in IndexedDB (like reports) or will they require a backend API?
- How will surgical team permissions/roles (designer vs. surgeon vs. clinical reviewer) be enforced?
- Will share links store metadata (recipient, expiry, guest flag) server-side or rely on client-side token validation?
- What format/schema will email invitations follow, and which mail service integration?

---

## Subsystem: Build, config, deployment, testing, domain framing (key: build-config-domain)

## 3D Surgical Viewer v2.0 — Build System, Configuration & Domain Analysis

### High-Level Domain Framing

**3D Surgical Viewer** is a browser-based 3D surgical/dental planning visualization app built with React + Three.js. The application is designed for surgical professionals to:
- Load and inspect 3D models (STL, OBJ, 3MF formats)
- Create annotations (distances, angles, splines, notes)
- Define cutting planes, sections, and Boolean operations
- Generate surgical reports (PDF export with PPTX reader support)
- Protect access via a frontend password gate (SHA-256 hashing, soft authentication for staging)
- Support light/dark themes with responsive sidebar/toolbar/viewport layout

The app **requires no backend or database** — it is a pure SPA (Single Page Application) with all computation and state management in the browser. Data can be saved locally via IndexedDB.

---

### Build & Dev Scripts (package.json:6-11)

```
"dev": "vite"
  → Launches dev server on port 5173 with hot reload, auto-opens browser
"build": "tsc -b && vite build"
  → Full TypeScript typecheck, then Vite production bundle → dist/
"preview": "vite preview"
  → Preview the production build locally
"typecheck": "tsc -b --noEmit"
  → Standalone type validation without emitting
```

**Note:** No test runner (jest/vitest), no test files detected. **Zero tests exist** in the codebase.

---

### Vite Configuration (vite.config.ts)

- **Framework:** React (via @vitejs/plugin-react)
- **Port:** 5173 (opens automatically with `dev`)
- **Path alias:** `@/` → `./src/` for cleaner imports
- **Dev server:** Includes open: true
- **Worker handling:** Not explicitly configured; Vite 6.0.1 handles `.worker.ts` files automatically
- **Base path:** Default (root `/`); no subpath routing configured
- **Output:** Vite builds to `dist/` by default (code-split, minified)

Web Workers are used for:
- `src/viewer/loaders/parsers.worker.ts` — STL/OBJ/3MF parsing on worker thread via Comlink
- `src/viewer/csg/csg.worker.ts` — Boolean CSG operations off-main-thread

---

### TypeScript Configuration

**tsconfig.json (root)** — Project references:
- References `tsconfig.app.json` (app code)
- References `tsconfig.node.json` (build tooling)

**tsconfig.app.json** (app code):
- **Target:** ES2022
- **Lib:** ES2022, DOM, DOM.Iterable
- **Module:** ESNext
- **JSX:** react-jsx (automatic)
- **Path alias:** `@/*` → `src/*`
- **Strict mode:** On (noUnusedLocals, noUnusedParameters, noFallthroughCasesInSwitch)
- **No emit:** True (tsc checks only; Vite handles transpilation)

**tsconfig.node.json** — Vite config compilation
- Target: ES2022
- Lib: ES2023
- Scope: `vite.config.ts` only

**All configs use:**
- `skipLibCheck: true`
- `moduleResolution: "bundler"`
- `isolatedModules: true`
- `allowImportingTsExtensions: true`

---

### Entry Point & HTML (index.html)

```html
<!doctype html>
<html lang="en" data-theme="dark">  <!-- Dark theme by default -->
<meta name="theme-color" content="#0f1115" />  <!-- iOS theme color -->
<title>3D Surgical · 3D Viewer</title>
<link rel="preconnect" href="https://fonts.googleapis.com" />  <!-- Google Fonts -->
<!-- Fonts: Mulish (headings), DM Sans (body), JetBrains Mono (code) -->
<div id="root"></div>
<script type="module" src="/src/main.tsx"></script>
```

**Main entry (src/main.tsx):**
- React 18 StrictMode
- BrowserRouter for routing
- Radix UI Tooltip Provider (200ms delay, 300ms skip delay)
- PDF.js worker initialization: `pdfjs.GlobalWorkerOptions.workerSrc` via `import.meta.url` (Vite asset resolution)
- App shell loads branding.css global styles

---

### Dependency Inventory (Grouped by Purpose)

#### **Core React & UI Framework**
- `react` 18.3.1 — Framework
- `react-dom` 18.3.1 — DOM rendering
- `react-router-dom` 6.28.0 — App routing (/case/:id, /case/demo default)
- `zustand` 5.0.2 — State management (8 stores: UI, stage, collections, tool, selection, toast, loader)

#### **3D Graphics & Geometry**
- `three` 0.160.1 — 3D engine
- `three-mesh-bvh` 0.7.8 — Bounding volume hierarchy acceleration for raycast/selection
- `three-bvh-csg` 0.0.17 — Boolean CSG operations (cut, union, difference)
- `comlink` 4.4.1 — Web Worker RPC (parser & CSG workers)

#### **UI Component Libraries**
- `@radix-ui/react-dialog` 1.1.2 — Modal dialogs
- `@radix-ui/react-dropdown-menu` 2.1.4 — Dropdown menus
- `@radix-ui/react-popover` 1.1.4 — Popover panels
- `@radix-ui/react-slider` 1.2.2 — Range sliders (for tool settings)
- `@radix-ui/react-tabs` 1.1.2 — Tab navigation (sidebar)
- `@radix-ui/react-tooltip` 1.1.6 — Tooltips
- `lucide-react` 0.460.0 — Icon library (Eye, Lock, etc.)

#### **Document & Rendering**
- `react-pdf` 9.1.1 — PDF viewing/rendering (PPTX report reader)
- `pdfjs-dist` 4.8.69 — PDF.js backend (pinned to exact version 4.8.69)
- `qrcode.react` 4.2.0 — QR code generation (reports)

#### **Utilities**
- `nanoid` 5.0.7 — Unique ID generation (annotations, objects)
- `idb` 8.0.0 — IndexedDB wrapper (local data persistence)
- `react-zoom-pan-pinch` 3.6.1 — Pan/zoom controls for 2D views

#### **Dev Dependencies**
- `typescript` 5.6.3 — Language & type checking
- `vite` 6.0.1 — Build tool & dev server
- `@vitejs/plugin-react` 4.3.4 — React Fast Refresh
- `@types/react`, `@types/react-dom`, `@types/three` — Type definitions
- `@types/node` 22.10.0 — Node.js types (for build scripts)

**No test runner, no testing libraries, no linting tools.**

---

### Environment Variables & Feature Flags

**Usage:**
- `import.meta.env.DEV` checked in:
  - `src/viewer/core/DisposalRegistry.ts:114` — Console warnings on GPU resource leaks (dev-only)
  - `src/viewer/annotations/handles/HandleDragController.ts:211` — Debug logs for annotation snapping (dev-only)

**No custom env vars defined.** The `.gitignore` reserves `.env` and `.env.*` files but none exist in the repo.

**PDF.js worker URL:** Resolved via `import.meta.url` (Vite-managed asset):
```typescript
pdfjs.GlobalWorkerOptions.workerSrc = new URL(
  'pdfjs-dist/build/pdf.worker.min.mjs',
  import.meta.url,
).toString();
```

---

### Branding & Theme System (src/styles/branding.css)

**Single-source-of-truth CSS custom properties:** All theme colors, typography, spacing, motion, Z-layers defined at `:root`.

#### **Theme Colors**
- **Dark theme** (default, `[data-theme="dark"]`):
  - `--bg-app: #0b0d11` — App background
  - `--accent: #f37021` — 3D Surgical Orange (brand color)
  - `--text: #e7eaf0` — Foreground text
  - `--border: #232a35` — Dividers
  
- **Light theme** (`[data-theme="light"]`):
  - `--bg-app: #f5f6f8`
  - `--text: #161a22`
  - Same accent (`#f37021`)

#### **Typography**
- **Body:** DM Sans (system fallback)
- **Headings:** Mulish
- **Monospace:** JetBrains Mono
- **Sizes:** `--fs-11` through `--fs-20` (11px–20px)
- **Line height:** tight (1.15), snug (1.3), normal (1.5)

#### **Layout Tokens**
- `--header-h: 48px`
- `--sidebar-w: 320px` / `--sidebar-w-collapsed: 48px`
- `--toolbar-w: 62px`

#### **Motion**
- Easing: `--ease-out`, `--ease-in-out`
- Durations: `--dur-fast: 120ms`, `--dur: 180ms`, `--dur-slow: 240ms`

#### **Z-layers**
- Base (1), Toolbar (10), Overlay (20), Popover (50), Tooltip (60)

**BrandMark.tsx** displays:
- Wordmark logo (theme-specific SVG: `/logo-dark.svg` or `/logo-light.svg`)
- Version pill: "v2.0.0"

**ThreeDSurgicalLogo.tsx** — Inline 3DS monogram:
- Radial gradient fill with `var(--accent)` and `var(--accent-fg)`
- Stipple dot pattern (concentric rings)
- Inherits theme colors via CSS custom properties

---

### Routing & Password Gate (App.tsx, PasswordGate.tsx)

**App routing:**
```typescript
<Route path="/case/:id" element={<AppShell />} />
<Route path="*" element={<Navigate to="/case/demo" replace />} />
```
Default case ID: `demo` (accessible without params).

**PasswordGate (src/app/PasswordGate.tsx):**
- **Soft authentication** for staging deployments (NOT real security)
- SHA-256 password hash embedded: `27da3c0fc53a3de897932da0b28843b688369e1a2231393543bc529ba638af0c`
- Computed in browser using Web Crypto API (SubtleCrypto)
- Constant-time comparison to prevent timing attacks
- Throttles attempts: 250ms × attempt²  (caps at 2.5s)
- Unlock state lives in React memory only — **every page reload re-prompts**
- Full-screen lock screen with theme-aware logo

---

### App Architecture (AppShell.tsx)

Layout grid:
```
┌─ Header (48px) ────────────────────────┐
├─ Sidebar  │ Toolbar │ Main (Viewport) │
│   (320px) │ (62px)  │   (flex: 1)     │
│           │         │   ├─ 3D Canvas  │
│           │         │   └─ StatusBar  │
└────────────────────────────────────────┘
```

**Sidebar collapse:**
- CSS custom property `--sidebar-current-w` toggled dynamically (uiStore: sidebarCollapsed)
- Collapses from 320px → 48px
- Responsive layout via CSS variables

**Main providers:**
- `ViewerProvider` — 3D engine context (SceneManager, tools, loaders, selection)
- `ReportsProvider` — Surgical report generation pipeline

**UI overlays:**
- `ToastContainer` — Notifications (success, error, warning, info)
- `LoaderOverlay` — Full-screen file/folder loading spinner

---

### Viewer Architecture (ViewerProvider.tsx, ~493 lines)

**Context exports:**
```typescript
interface ViewerContextValue {
  canvasEl: HTMLCanvasElement
  manager: SceneManager | null
  registry: SceneObjectRegistry | null
  loader: LoaderService | null
  annotations: AnnotationRegistry | null
  planes: PlaneRegistry | null
  sections: SectionRegistry | null
  selection: SceneObjectSelection | null
  toolManager: ToolManager | null
  history: UndoStack | null
  tools: ToolSet  // { distance, angle, spline, note3d, transform, plane, mirror, section, cut, boolean }
  primitives: PrimitiveFactory | null
  cameraMode: CameraMode
  activeToolId: ToolId
}
```

**Tool suite (10 tools):**
1. **DistanceTool** — Measure distances between 3D points
2. **AngleTool** — Measure angles between planes/vectors
3. **SplineTool** — Draw curved annotations
4. **Note3DTool** — Place text notes in 3D space
5. **TransformTool** — Move/rotate/scale objects
6. **PlaneTool** — Create cutting/reference planes
7. **MirrorTool** — Mirror geometry across planes
8. **SectionTool** — Slice geometry along planes
9. **CutTool** — Boolean subtraction
10. **BooleanTool** — Union/difference/intersection operations

**Key subsystems:**
- **SceneManager** — Three.js scene hierarchy, rendering loop
- **LoaderService** — File parsing (STL, OBJ, 3MF) via web worker
- **AnnotationRegistry** — Manage all annotations (visual + data)
- **PlaneRegistry** — Define cutting/reference planes
- **SectionRegistry** — Cross-section slicing
- **SceneObjectSelection** — Multi-select, highlight, properties
- **ToolManager** — Active tool dispatch
- **UndoStack** — Redo/undo history
- **CSGService** — Boolean operations worker
- **PrimitiveFactory** — Spawn predefined shapes (boxes, spheres, cylinders)

**File I/O:**
- `pickFiles()` — Open file dialog for 3D models
- `pickFolder()` — Open folder picker (multi-file load)
- `loadFiles(files: ArrayLike<File>)` — Programmatic load from File API

---

### Stores (Zustand, src/store/)

**8 reactive stores:**

1. **uiStore** — UI state (theme, sidebarCollapsed, activeTab, activeStage)
2. **stageStore** — Surgical stages/steps metadata (stage name, notes, completed)
3. **collectionsStore** — Named groups of objects/annotations
4. **toolStore** — Active tool ID + options
5. **selectionStore** — Selected object IDs, multi-select state
6. **toastStore** — Toast notifications queue + `toast()` helper
7. **loaderStore** — File loading progress (LoaderHandle + LoaderState)

All exported via: `export { useXyzStore } from './xyzStore'`

---

### 3D Loaders (src/viewer/loaders/)

**Supported formats:** STL, OBJ, 3MF

**Architecture:**
- `LoaderService.ts` — Main loader facade
- `parsers.worker.ts` — Web worker running Three.js loaders (STLLoader, OBJLoader, ThreeMFLoader)
- `parserApi.ts` — Comlink RPC interface
- `types.ts` — `ParsedGeometryPayload`, `ParsedMultiPayload`
- `meshFactory.ts` — Convert parsed geometry → Three.js meshes
- `materials.ts` — Material library (colors, finishes)
- `colorPalette.ts` — Predefined color schemes
- `fileTypes.ts` — File type detection/validation

**Worker threading:**
- Parser never touches DOM or renderer
- Returns transferable `Float32Array` (positions, normals, indices)
- Main thread rebuilds `BufferGeometry` from arrays

---

### Resource Management (DisposalRegistry)

**Tracks GPU resources:**
- `THREE.BufferGeometry`
- `THREE.Material`
- `THREE.Texture`
- `THREE.WebGLRenderTarget`

**API:**
- `track<T>(obj: T): T` — Register a resource
- `trackMany<T>(objs: T[]): T[]` — Bulk register
- `disposeOne(obj)` — Untrack and call `.dispose()`
- `disposeAll()` — Cleanup everything (on app unmount)

**Dev-mode warnings:** Logs console.warn if resources leaked after `disposeAll()` (src/viewer/core/DisposalRegistry.ts:114)

---

### Web Workers

**Two dedicated workers:**

1. **parsers.worker.ts** (src/viewer/loaders/)
   - Loads STL, OBJ, 3MF files
   - Exposes API via Comlink `expose()`
   - Returns transferable geometry payloads

2. **csg.worker.ts** (src/viewer/csg/)
   - Boolean CSG operations (cut, union, difference)
   - Offloads expensive geometry calculations off-main-thread

Both use Comlink for RPC:
```typescript
import { expose, transfer } from 'comlink';
// Worker exposes API
expose({ methodName: (...) => {...} });

// Main thread calls via proxy
const worker = wrap(new Worker(...));
await worker.methodName(...);
```

---

### Annotations & Geometry (src/viewer/annotations/, src/viewer/geometry/)

**Annotation types:**
- `DistanceAnnotation` — Line with dimension label
- `AngleAnnotation` — Arc with degree label
- `NoteAnnotation` — Text label
- `SplineAnnotation` — Curved path

**Plane system:**
- `Plane.ts` — Geometric plane definition
- `PlaneFactory.ts` — Create planes from interaction
- `PlaneLayer.ts` — Render plane visuals
- `PlaneRegistry.ts` — Track all planes
- `planeMath.ts` — Plane math utilities (intersection, projection)

**Visual rendering:**
- `makeLabel.ts` — Render dimension text
- `makeArc.ts` — Draw angle arc
- `makeLine2.ts` — Render 2D lines (annotations)

**Handle system:**
- `ControlPoint.ts` — Draggable 3D handle
- `HandleDragController.ts` — Drag interaction + snapping
- `scaleForCamera.ts` — Perspective-aware handle sizing (stays readable at distance)

---

### Reports & Serialization (src/reports/, src/serialization/)

**Report generation:**
- `ReportRegistry.ts` — Manage report templates
- `ReportClient.ts` — Report API (cloud/remote)
- `LocalReportClient.ts` — Local report generation
- `thumbnails.ts` — Capture viewport thumbnail for reports
- `uploadPipeline.ts` — Upload workflow
- `fileValidation.ts` — Validate input files
- `pptxReader.ts` — Parse PPTX templates (custom annotations, case info)

**Serialization:**
- `planSerializer.ts` — Save/load plane geometry
- `stlExporter.ts` — Export geometry as STL
- `zipWriter.ts` — Bundle reports into ZIP archives

**React bridge:**
- `reports/react/` — React hooks for report context (accessed by UI components)

---

### CSS Module-Based Styling

All component styling uses `.module.css` (CSS Modules):
- `BrandMark.module.css`
- `PasswordGate.module.css`
- `AppShell.module.css`
- etc.

No inline styles. No CSS-in-JS library. Modules scoped per component.

**Global branding:**
- `src/styles/branding.css` — Imported in main.tsx
- Sets up CSS custom properties, reset, scrollbar, focus-visible

---

### CI/CD & Deployment

**NONE EXISTS.**

No `.github/workflows/` directory. No CI/CD pipeline configured.

**Deployment model:**
- Static SPA — serve `dist/` via web server (Nginx, Apache, S3, etc.)
- Vite build command: `tsc -b && vite build`
- Output: `dist/` with index.html, assets, chunk files
- No server-side rendering, no backend needed
- Password gate is **frontend-only** (not real security)

**Staging suitability:**
- Soft password gate suitable for staging/demo environments
- Real production deployment should add:
  - Server-side authentication/authorization
  - HTTPS
  - Content Security Policy (CSP)
  - Subresource Integrity (SRI) for external assets

---

### Git Configuration

**.gitignore (standard Vite setup):**
- `node_modules/`, `dist/`, `dist-ssr/`, `.vite/`
- IDE files: `.vscode/*` (except extensions.json), `.idea/`, `*.suo`
- Environment files: `.env`, `.env.*` (except `.env.example`)
- OS files: `.DS_Store`, `Thumbs.db`
- Temp: `*.local`, `*.sw?`

**No .github directory** (no Actions, no workflows).

---

### Project Metadata

```json
{
  "name": "3d-surgical-viewer",
  "private": true,
  "version": "1.0.0",
  "type": "module"  // ES modules
}
```

---

### Summary: What Does NOT Exist

- **No tests** — Zero test files, no test runner, no coverage
- **No CI/CD** — No GitHub Actions, no deployment pipeline
- **No backend** — Pure frontend SPA, no API calls
- **No database** — Local IndexedDB only (browser storage)
- **No Docker** — No containerization
- **No environment config files** — No .env.example, no deployment configs
- **No linting** — No ESLint, Prettier, etc.
- **No analytics** — No tracking/telemetry
- **No real auth** — Soft SHA-256 frontend password only

---

### Key Files Reference

| Path | Purpose |
|------|---------|
| **package.json** | Dependencies, scripts (dev, build, preview, typecheck) |
| **vite.config.ts** | Vite config (React plugin, port 5173, @ alias) |
| **tsconfig.json** | Root TypeScript config (app + node configs) |
| **tsconfig.app.json** | App code: ES2022, strict mode, JSX react-jsx |
| **index.html** | Entry HTML, loads src/main.tsx, Google Fonts |
| **src/main.tsx** | React bootstrap, Vite asset resolution for PDF.js worker |
| **src/App.tsx** | Router: /case/:id, /case/demo default, PasswordGate |
| **src/app/PasswordGate.tsx** | SHA-256 frontend auth gate, soft staging protection |
| **src/app/AppShell.tsx** | Layout shell: Header, Sidebar, Toolbar, Viewport, StatusBar |
| **src/app/ViewerProvider.tsx** | 3D engine context: SceneManager, tools, loaders, selection |
| **src/styles/branding.css** | Theme tokens, CSS custom properties (dark/light) |
| **src/components/header/BrandMark.tsx** | Logo + version pill |
| **src/assets/ThreeDSurgicalLogo.tsx** | Inline SVG monogram (3DS stipple mark) |
| **src/store/** | 8 Zustand stores (UI, stage, collection, tool, selection, toast, loader) |
| **src/viewer/loaders/parsers.worker.ts** | Web worker: STL/OBJ/3MF parsing via Three.js |
| **src/viewer/csg/csg.worker.ts** | Web worker: Boolean CSG operations |
| **src/viewer/core/DisposalRegistry.ts** | GPU resource tracking and cleanup |
| **.gitignore** | Standard Vite setup (node_modules, dist, .env, IDE files) |
| **.claude/settings.json** | Permission allowlist for npm, tsc, bash commands |



**Key files:** package.json, vite.config.ts, tsconfig.json, tsconfig.app.json, index.html, src/main.tsx, src/App.tsx, src/app/PasswordGate.tsx, src/app/AppShell.tsx, src/app/ViewerProvider.tsx, src/styles/branding.css, src/components/header/BrandMark.tsx, src/assets/ThreeDSurgicalLogo.tsx, src/store/index.ts, src/viewer/loaders/parsers.worker.ts, src/viewer/csg/csg.worker.ts, src/viewer/core/DisposalRegistry.ts, .gitignore, .claude/settings.json

**Unknowns:** - Whether dist/ contains source maps (useful for debugging minified prod builds)
- Whether ReportsProvider/ReportClient connects to an actual backend API or is local-only
- Exact password hash preimage (27da3c0fc... maps to what plaintext? — not disclosed in code)
- Whether the 'demo' case has hardcoded sample geometry or loads from an external resource
- Deployment target infrastructure (AWS S3, Vercel, traditional web host, etc.)
- Whether PPTX report generation requires external API or pure client-side
- How 'case/:id' data is persisted (IndexedDB structure is hidden in store code)
