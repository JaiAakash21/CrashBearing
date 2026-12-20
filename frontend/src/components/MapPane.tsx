"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import L from "leaflet";
import "leaflet/dist/leaflet.css";
import type { CandidateView } from "@/lib/adapt";
import type { Dataset, Edge, Point, RunState } from "@/lib/types";
import { edgeLabel } from "@/lib/format";
import { IconCrosshair, IconPin, IconReset } from "./Icons";

interface Props {
  dataset: Dataset;
  region: string | null;
  activeRegionFilter: string;
  callerPosition: Point | null;
  callerRadius: number | null;
  candidates: CandidateView[];
  previousCandidates: CandidateView[] | null;
  selectedEdgeId: string | null;
  confirmedEdgeId: string | null;
  runState: RunState | null;
  previousRunState: RunState | null;
  revision: number | null;
  placing: boolean;
  onRegionFilterChange: (region: string) => void;
  onPlace: (p: Point) => void;
  onTogglePlacing: () => void;
  onSelectCandidate: (edgeId: string) => void;
}

const COLORS = {
  roadCasing: "#c9d4de",
  roadSurface: "#586d7e",
  roadUnknown: "#7b8f9f",
  laneMark: "#f8fafc",
  median: "#d5dfe8",
  provisional: "#0b726c",
  provisionalCasing: "#064c48",
  tied: "#d97706",
  tiedCasing: "#92400e",
  competing: "#d97706",
  competingCasing: "#92400e",
  rejected: "#b94a48",
  rejectedCasing: "#7f2d2b",
  confirmed: "#166534",
  confirmedCasing: "#0e4322",
  caller: "#1d4ed8",
  selectedHalo: "#0f1f2b",
  grid: "#dae3ea",
};

const ll = (x: number, y: number): L.LatLngTuple => [y, x];

function heading(g: Point[]): number {
  const a = g[0];
  const b = g[g.length - 1];
  return (Math.atan2(b.y - a.y, b.x - a.x) * 180) / Math.PI;
}

function pointAlong(g: Point[], t: number): [number, number] {
  const a = g[0];
  const b = g[g.length - 1];
  return [a.x + (b.x - a.x) * t, a.y + (b.y - a.y) * t];
}

function boundsForEdges(edges: Edge[], extraPoints: Point[] = []): L.LatLngBounds | null {
  const xs = [...edges.flatMap((e) => e.geometry.map((p) => p.x)), ...extraPoints.map((p) => p.x)];
  const ys = [...edges.flatMap((e) => e.geometry.map((p) => p.y)), ...extraPoints.map((p) => p.y)];
  if (!xs.length || !ys.length) return null;
  const minX = Math.min(...xs);
  const maxX = Math.max(...xs);
  const minY = Math.min(...ys);
  const maxY = Math.max(...ys);
  const spanX = Math.max(maxX - minX, 40);
  const spanY = Math.max(maxY - minY, 40);
  const padX = Math.max(30, spanX * 0.16);
  const padY = Math.max(28, Math.min(spanX * 0.22, Math.max(spanY * 1.1, 56)));
  return L.latLngBounds(ll(minX - padX, minY - padY), ll(maxX + padX, maxY + padY));
}

function pickNiceMetres(rawMetres: number): number {
  const nice = [10, 20, 25, 50, 100, 150, 200, 250, 500, 1000, 2000];
  for (const n of nice) {
    if (n >= rawMetres) return n;
  }
  return Math.round(rawMetres / 500) * 500;
}

export default function MapPane(props: Props) {
  const {
    dataset, region, activeRegionFilter, callerPosition, callerRadius,
    candidates, previousCandidates, selectedEdgeId, confirmedEdgeId,
    runState, previousRunState, revision, placing,
    onRegionFilterChange, onPlace, onTogglePlacing, onSelectCandidate,
  } = props;

  const host = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<L.Map | null>(null);
  const layerRef = useRef<L.LayerGroup | null>(null);
  const placingRef = useRef(placing);
  const onPlaceRef = useRef(onPlace);
  const lastFitKey = useRef<string>("");
  const prevRevRef = useRef<number | null>(null);

  const [scaleInfo, setScaleInfo] = useState<{ label: string; px: number }>({ label: "50 m", px: 60 });
  const [toast, setToast] = useState<string | null>(null);
  const [compareMode, setCompareMode] = useState<"after" | "before">("after");

  const canCompare = Boolean(previousCandidates && previousCandidates.length > 0 && revision !== null && revision >= 2);
  const shownCandidates = canCompare && compareMode === "before" ? previousCandidates! : candidates;
  const shownState = canCompare && compareMode === "before" ? previousRunState : runState;
  const shownConfirmed = canCompare && compareMode === "before" ? null : confirmedEdgeId;

  useEffect(() => {
    setCompareMode("after");
  }, [revision]);

  useEffect(() => {
    placingRef.current = placing;
    onPlaceRef.current = onPlace;
    if (host.current) host.current.style.cursor = placing ? "crosshair" : "";
  }, [placing, onPlace]);

  useEffect(() => {
    if (revision !== null && prevRevRef.current !== null && revision > prevRevRef.current) {
      const lead = candidates[0];
      const leadEdge = lead ? dataset.edges.find((e) => e.id === lead.edge_id) : undefined;
      const msg = confirmedEdgeId
        ? `Confirmed · Rev ${revision}`
        : leadEdge
          ? `Updated · Rev ${revision} · ${leadEdge.road_name}`
          : `Updated · Rev ${revision}`;
      setToast(msg);
      const t = window.setTimeout(() => setToast(null), 4200);
      prevRevRef.current = revision;
      return () => window.clearTimeout(t);
    }
    prevRevRef.current = revision;
    if (revision === null) setToast(null);
  }, [revision, candidates, confirmedEdgeId, dataset.edges]);

  const updateScale = useCallback((m: L.Map) => {
    const p1 = m.containerPointToLatLng([20, 20]);
    const p2 = m.containerPointToLatLng([120, 20]);
    const metresPer100px = Math.abs(p2.lng - p1.lng);
    if (!Number.isFinite(metresPer100px) || metresPer100px <= 0) return;
    const target = pickNiceMetres(metresPer100px * 0.7);
    const px = Math.max(36, Math.min(120, Math.round((target / metresPer100px) * 100)));
    setScaleInfo({ label: target >= 1000 ? `${target / 1000} km` : `${target} m`, px });
  }, []);

  useEffect(() => {
    if (!host.current || mapRef.current) return;
    const m = L.map(host.current, {
      crs: L.CRS.Simple,
      minZoom: -5,
      maxZoom: 3,
      zoomSnap: 0.1,
      zoomDelta: 0.5,
      attributionControl: false,
      zoomControl: true,
    });
    m.on("click", (ev: L.LeafletMouseEvent) => {
      if (placingRef.current) {
        onPlaceRef.current({ x: Math.round(ev.latlng.lng), y: Math.round(ev.latlng.lat) });
      }
    });
    m.on("zoomend moveend", () => updateScale(m));
    layerRef.current = L.layerGroup().addTo(m);
    mapRef.current = m;
    let lastW = host.current.clientWidth;
    const ro = new ResizeObserver((entries) => {
      const w = entries[0]?.contentRect.width ?? lastW;
      m.invalidateSize({ animate: false });
      if (w > 100 && Math.abs(w - lastW) > 60) {
        lastFitKey.current = "";
      }
      lastW = w;
      updateScale(m);
    });
    ro.observe(host.current);
    return () => {
      ro.disconnect();
      m.remove();
      mapRef.current = null;
      layerRef.current = null;
    };
  }, [updateScale]);

  const effectiveRegion = activeRegionFilter !== "all" ? activeRegionFilter : region;

  const visibleEdges = useCallback((): Edge[] => {
    if (effectiveRegion && dataset.edges.some((e) => e.region === effectiveRegion)) {
      return dataset.edges.filter((e) => e.region === effectiveRegion);
    }
    return dataset.edges;
  }, [dataset.edges, effectiveRegion]);

  const fitToView = useCallback((force = false) => {
    const m = mapRef.current;
    if (!m) return;
    const edges = visibleEdges();
    const extra: Point[] = [];
    if (callerPosition) {
      const b0 = boundsForEdges(edges);
      if (b0) {
        const cx = (b0.getWest() + b0.getEast()) / 2;
        const cy = (b0.getSouth() + b0.getNorth()) / 2;
        if (Math.hypot(callerPosition.x - cx, callerPosition.y - cy) <= 1500) {
          extra.push(callerPosition);
        }
      }
    }
    const bounds = boundsForEdges(edges, extra);
    if (!bounds) return;
    const key = effectiveRegion ?? "all";
    if (force || lastFitKey.current !== key) {
      m.invalidateSize({ animate: false });
      m.fitBounds(bounds, { padding: [36, 36], maxZoom: 2.2, animate: !force && lastFitKey.current !== "" });
      lastFitKey.current = key;
      updateScale(m);
    }
  }, [callerPosition, effectiveRegion, visibleEdges, updateScale]);

  const focusCandidate = useCallback(() => {
    const m = mapRef.current;
    if (!m) return;
    const targetId = selectedEdgeId ?? confirmedEdgeId ?? candidates[0]?.edge_id;
    const edge = targetId ? dataset.edges.find((e) => e.id === targetId) : undefined;
    if (!edge) {
      fitToView(true);
      return;
    }
    const bounds = boundsForEdges([edge]);
    if (bounds) {
      m.fitBounds(bounds, { padding: [64, 64], maxZoom: 2.2, animate: true });
    }
  }, [selectedEdgeId, confirmedEdgeId, candidates, dataset.edges, fitToView]);

  useEffect(() => {
    const m = mapRef.current;
    const g = layerRef.current;
    if (!m || !g) return;
    g.clearLayers();

    const edges = visibleEdges();
    const visibleIds = new Set(edges.map((e) => e.id));
    const byEdge = new Map(dataset.edges.map((e) => [e.id, e]));
    const fullBounds = boundsForEdges(edges);

    // 1. Adaptive metric grid
    if (fullBounds) {
      const span = Math.max(fullBounds.getEast() - fullBounds.getWest(), fullBounds.getNorth() - fullBounds.getSouth());
      const step = span <= 500 ? 50 : span <= 1200 ? 100 : 250;
      const gWest = Math.floor((fullBounds.getWest() - step) / step) * step;
      const gEast = Math.ceil((fullBounds.getEast() + step) / step) * step;
      const gSouth = Math.floor((fullBounds.getSouth() - step) / step) * step;
      const gNorth = Math.ceil((fullBounds.getNorth() + step) / step) * step;
      for (let gx = gWest; gx <= gEast; gx += step) {
        L.polyline([ll(gx, gSouth), ll(gx, gNorth)], { color: COLORS.grid, weight: 1, opacity: 0.72, interactive: false }).addTo(g);
        if (gx % (step * 2) === 0 && gx >= fullBounds.getWest() && gx <= fullBounds.getEast()) {
          L.marker(ll(gx, fullBounds.getSouth()), {
            interactive: false,
            icon: L.divIcon({ className: "grid-label", html: `${gx}m`, iconSize: [44, 14], iconAnchor: [22, -4] }),
          }).addTo(g);
        }
      }
      for (let gy = gSouth; gy <= gNorth; gy += step) {
        L.polyline([ll(gWest, gy), ll(gEast, gy)], { color: COLORS.grid, weight: 1, opacity: 0.72, interactive: false }).addTo(g);
      }
    }

    // 2. Median strip between paired divided carriageways of the same road_ref
    const byRef = new Map<string, Edge[]>();
    for (const e of edges) {
      if (e.connector) continue;
      const list = byRef.get(e.road_ref) ?? [];
      list.push(e);
      byRef.set(e.road_ref, list);
    }
    byRef.forEach((group) => {
      if (group.length !== 2) return;
      const [a, b] = group;
      const ay = a.geometry[0].y;
      const by = b.geometry[0].y;
      const gap = Math.abs(ay - by);
      if (gap > 4 && gap <= 130) {
        const minX = Math.max(Math.min(a.geometry[0].x, a.geometry[a.geometry.length - 1].x),
                              Math.min(b.geometry[0].x, b.geometry[b.geometry.length - 1].x));
        const maxX = Math.min(Math.max(a.geometry[0].x, a.geometry[a.geometry.length - 1].x),
                              Math.max(b.geometry[0].x, b.geometry[b.geometry.length - 1].x));
        if (maxX > minX) {
          const midY = (ay + by) / 2;
          L.polyline([ll(minX, midY), ll(maxX, midY)], {
            color: COLORS.median,
            weight: gap >= 60 ? 12 : 4,
            opacity: 0.85,
            interactive: false,
            dashArray: "8 6",
          }).addTo(g);
        }
      }
    });

    // 3. Base carriageway geometry
    const candByEdge = new Map(shownCandidates.map((c) => [c.edge_id, c]));
    const topScore = shownCandidates.length ? Math.max(...shownCandidates.map((c) => c.score)) : null;
    const topCount = topScore !== null ? shownCandidates.filter((c) => c.score === topScore).length : 0;

    for (const e of edges) {
      const pts = e.geometry.map((p) => ll(p.x, p.y));
      L.polyline(pts, {
        color: COLORS.roadCasing,
        weight: e.connector ? 10 : 16,
        lineCap: "round",
        lineJoin: "round",
        opacity: 0.95,
        interactive: false,
      }).addTo(g);
      if (!candByEdge.has(e.id)) {
        const surface = L.polyline(pts, {
          color: e.direction === "unknown" ? COLORS.roadUnknown : COLORS.roadSurface,
          weight: e.connector ? 6 : 11,
          lineCap: "butt",
          dashArray: e.direction === "unknown" ? "5 5" : undefined,
        }).addTo(g);
        surface.bindTooltip(`${edgeLabel(e, e.id)} · ${e.road_ref}${e.access !== "allowed" ? ` · access ${e.access}` : ""}`, { sticky: true });
        if (!e.connector) {
          L.polyline(pts, { color: COLORS.laneMark, weight: 1.5, dashArray: "8 8", opacity: 0.65, interactive: false }).addTo(g);
        }
      }
    }

    // 4. Candidate segments with strictly honest visual hierarchy:
    //    Confirmed (green) > Provisional unique lead (teal) > Tied (amber, NEVER uniquely green/teal!)
    //    > Competing (dashed amber) > Rejected/negative score (muted crimson-slate).
    for (const c of shownCandidates) {
      const e = byEdge.get(c.edge_id);
      if (!e || !visibleIds.has(e.id)) continue;
      const pts = e.geometry.map((p) => ll(p.x, p.y));
      const isConfirmed = shownConfirmed === c.edge_id;
      const isTop = topScore !== null && c.score === topScore;
      const isTiedTop = isTop && topCount > 1;
      const isUniqueProvisional = !isConfirmed && isTop && topCount === 1 && shownState === "PROVISIONAL";
      const isRejected = !isConfirmed && c.score < 0;
      const isSelected = c.edge_id === selectedEdgeId;

      if (isSelected) {
        L.polyline(pts, {
          color: COLORS.selectedHalo,
          weight: e.connector ? 14 : 20,
          opacity: 0.92,
          lineCap: "round",
          interactive: false,
        }).addTo(g);
      }

      const casingColor = isConfirmed
        ? COLORS.confirmedCasing
        : isUniqueProvisional
          ? COLORS.provisionalCasing
          : isRejected
            ? COLORS.rejectedCasing
            : COLORS.tiedCasing;
      const strokeColor = isConfirmed
        ? COLORS.confirmed
        : isUniqueProvisional
          ? COLORS.provisional
          : isRejected
            ? COLORS.rejected
            : COLORS.tied;
      const dashed = isConfirmed || isUniqueProvisional
        ? undefined
        : isTiedTop
          ? "14 6"
          : isRejected
            ? "4 7"
            : "10 6";

      L.polyline(pts, {
        color: casingColor,
        weight: e.connector ? 9 : 14,
        opacity: isRejected ? 0.55 : 0.95,
        lineCap: "butt",
        interactive: false,
      }).addTo(g);

      const line = L.polyline(pts, {
        color: strokeColor,
        weight: e.connector ? 6 : 11,
        opacity: isRejected ? 0.65 : 1,
        lineCap: "butt",
        dashArray: dashed,
      }).addTo(g);

      const roleLabel = isConfirmed
        ? "Confirmed"
        : isUniqueProvisional
          ? "Provisional lead"
          : isTiedTop
            ? "Tied candidate"
            : isRejected
              ? "Conflicting / rejected"
              : "Competing";
      line.bindTooltip(`${roleLabel}: ${edgeLabel(e, e.id)} · score ${c.score} / 11`, { sticky: true });
      line.on("click", (ev) => {
        L.DomEvent.stopPropagation(ev);
        onSelectCandidate(c.edge_id);
      });

      if (!e.connector) {
        L.polyline(pts, { color: COLORS.laneMark, weight: 1.5, dashArray: "9 9", opacity: isRejected ? 0.35 : 0.65, interactive: false }).addTo(g);
      }

      const a = e.geometry[0];
      const b = e.geometry[e.geometry.length - 1];
      const bx = e.connector ? a.x : Math.min(a.x, b.x) + Math.abs(b.x - a.x) * 0.14;
      const by = e.connector ? (a.y + b.y) / 2 : a.y;
      const side = e.direction === "westbound" || e.direction === "southbound" ? -1 : 1;
      const offY = e.connector ? 0 : side * -30;
      const offX = e.connector ? -28 : 0;
      const badgeTone = isConfirmed ? "done" : isUniqueProvisional ? "lead" : isRejected ? "rej" : "alt";
      const badgeText = isConfirmed ? "✓" : isTiedTop ? "=" : String(c.rank);
      L.marker(ll(bx, by), {
        icon: L.divIcon({
          className: "rank-badge-wrap",
          html: `<span class="rank-badge ${badgeTone} ${isSelected ? "selected" : ""} ${isUniqueProvisional && canCompare && compareMode === "after" ? "promoted-pulse" : ""}">${badgeText}</span>`,
          iconSize: [24, 24],
          iconAnchor: [12 + offX, 12 + offY],
        }),
        keyboard: false,
      })
        .bindTooltip(`${roleLabel}: ${edgeLabel(e, e.id)} (score ${c.score} / 11)`, { direction: "top" })
        .on("click", (ev) => {
          L.DomEvent.stopPropagation(ev);
          onSelectCandidate(c.edge_id);
        })
        .addTo(g);
    }

    // 5. Directional arrows
    for (const e of edges) {
      if (e.direction === "unknown") continue;
      const deg = heading(e.geometry);
      for (const t of [0.32, 0.78]) {
        const [ax, ay] = pointAlong(e.geometry, t);
        L.marker(ll(ax, ay), {
          interactive: false,
          icon: L.divIcon({
            className: "dir-arrow",
            html: `<span style="transform:rotate(${-deg}deg)">➤</span>`,
            iconSize: [16, 16],
            iconAnchor: [8, 8],
          }),
        }).addTo(g);
      }
    }

    // 6. Junction caps
    const drawnNodes = new Set<string>();
    for (const e of edges) {
      for (const nid of [e.from_node, e.to_node]) {
        if (drawnNodes.has(nid)) continue;
        drawnNodes.add(nid);
        const node = dataset.nodes.find((n) => n.id === nid);
        if (!node) continue;
        L.marker(ll(node.point.x, node.point.y), {
          interactive: false,
          icon: L.divIcon({ className: "junction-cap", html: "<i></i>", iconSize: [8, 8], iconAnchor: [4, 4] }),
        }).addTo(g);
      }
    }

    // 7. Route shields positioned cleanly west of corridor start (zero overlap)
    byRef.forEach((group, ref) => {
      const xs = group.flatMap((e) => e.geometry.map((p) => p.x));
      const ys = group.flatMap((e) => e.geometry.map((p) => p.y));
      const lx = Math.min(...xs);
      const ly = (Math.min(...ys) + Math.max(...ys)) / 2;
      L.marker(ll(lx, ly), {
        interactive: false,
        icon: L.divIcon({
          className: "road-label-wrap",
          html: `<span class="road-label">${ref}</span>`,
          iconSize: [58, 18],
          iconAnchor: [68, 9],
        }),
      }).addTo(g);
    });

    // 8. Landmarks with alternating non-colliding pill tooltips
    const shownLandmarks = (dataset.landmarks ?? [])
      .filter((lm) => !effectiveRegion || !dataset.regions.includes(effectiveRegion) || lm.region === effectiveRegion)
      .sort((a, b) => a.point.x - b.point.x);
    shownLandmarks.forEach((lm, i) => {
      L.marker(ll(lm.point.x, lm.point.y), {
        interactive: false,
        icon: L.divIcon({ className: "landmark-pin", html: "<i></i>", iconSize: [10, 10], iconAnchor: [5, 5] }),
      })
        .bindTooltip(lm.label, {
          permanent: true,
          direction: i % 2 === 0 ? "top" : "bottom",
          offset: [0, i % 2 === 0 ? -12 : 12],
          className: "landmark-tip",
        })
        .addTo(g);
    });

    // 9. Caller handset position & GPS uncertainty circle (strictly separated from crash candidates)
    if (callerPosition) {
      if (callerRadius !== null && callerRadius > 0) {
        L.circle(ll(callerPosition.x, callerPosition.y), {
          radius: callerRadius,
          color: COLORS.caller,
          weight: 2,
          dashArray: "5 5",
          fillColor: COLORS.caller,
          fillOpacity: 0.12,
          interactive: false,
        }).addTo(g);
      }
      L.marker(ll(callerPosition.x, callerPosition.y), {
        interactive: false,
        icon: L.divIcon({
          className: "caller-pin-wrap",
          html: '<span class="caller-pin" title="Caller handset"></span>',
          iconSize: [18, 18],
          iconAnchor: [9, 9],
        }),
      })
        .bindTooltip(
          callerRadius !== null && callerRadius > 0 ? `Caller handset (±${callerRadius}m)` : "Caller handset",
          { permanent: true, direction: "right", offset: [12, 0], className: "caller-tip" },
        )
        .addTo(g);
    }

    fitToView(false);
  }, [dataset, effectiveRegion, callerPosition, callerRadius, shownCandidates, selectedEdgeId, shownConfirmed, shownState, canCompare, compareMode, onSelectCandidate, visibleEdges, fitToView]);

  const hasFocusableCandidate = Boolean(selectedEdgeId || confirmedEdgeId || candidates.length > 0);

  return (
    <section className="pane map-stage" aria-labelledby="map-h">
      <h2 id="map-h" className="sr-only">Offline synthetic corridor map</h2>

      <div className="map-toolbar">
        <div className="seg-pills" role="group" aria-label="Corridor view">
          <button
            type="button"
            className={`seg-pill ${activeRegionFilter === "all" ? "active" : ""}`}
            onClick={() => onRegionFilterChange("all")}
          >
            All
          </button>
          {dataset.regions.map((r) => (
            <button
              key={r}
              type="button"
              className={`seg-pill ${activeRegionFilter === r ? "active" : ""}`}
              onClick={() => onRegionFilterChange(r)}
            >
              {r.replace(/[_-]+/g, " ").replace(/\b\w/g, (c) => c.toUpperCase())}
            </button>
          ))}
        </div>

        <div className="map-actions">
          {canCompare && (
            <div className="seg-pills" role="group" aria-label="Clarification comparison">
              <button
                type="button"
                className={`seg-pill ${compareMode === "before" ? "active" : ""}`}
                onClick={() => setCompareMode("before")}
              >
                Before
              </button>
              <button
                type="button"
                className={`seg-pill ${compareMode === "after" ? "active" : ""}`}
                onClick={() => setCompareMode("after")}
              >
                After
              </button>
            </div>
          )}
          <button
            type="button"
            className={`btn btn-sm ${placing ? "btn-on" : "btn-quiet"}`}
            aria-pressed={placing}
            onClick={onTogglePlacing}
            title="Click the map to set caller handset position"
          >
            <IconPin width={13} height={13} />
            {placing ? "Cancel" : "Pin"}
          </button>
          <button
            type="button"
            className="btn btn-sm btn-quiet"
            disabled={!hasFocusableCandidate}
            onClick={focusCandidate}
            title="Focus selected or leading segment"
          >
            <IconCrosshair width={13} height={13} />
            Focus candidate
          </button>
          <button
            type="button"
            className="btn btn-sm btn-quiet"
            onClick={() => fitToView(true)}
            title="Reset corridor view"
          >
            <IconReset width={13} height={13} />
            Reset view
          </button>
        </div>
      </div>

      <div className="map-canvas-wrap">
        {toast && (
          <div className="map-update-toast" role="status" aria-live="polite">
            <span className="toast-dot" aria-hidden="true" />
            <span>{toast}</span>
          </div>
        )}
        {canCompare && compareMode === "before" && (
          <div className="map-compare-pill" role="status">Viewing prior state (before update)</div>
        )}
        <div
          ref={host}
          className="map-host"
          role="img"
          aria-label="Offline synthetic metric corridor map showing divided carriageways, caller handset position, landmarks, and candidate segments."
        />
        <div className="map-scale" aria-hidden="true">
          <span>{scaleInfo.label}</span>
          <div className="map-scale-bar" style={{ width: `${scaleInfo.px}px` }} />
        </div>
      </div>

      <div className="map-footer">
        <ul className="legend-inline" aria-label="Map legend">
          <li><span className="lg lg-lead" />Provisional</li>
          <li><span className="lg lg-alt" />Tied / competing</li>
          <li><span className="lg lg-done" />Confirmed</li>
          <li><span className="lg lg-rej" />Rejected</li>
          <li><span className="lg lg-caller" />Handset</li>
          <li><span className="lg lg-lm" />Landmark</li>
        </ul>
        <span className="map-attrib">Synthetic offline plane · No real roads</span>
      </div>
    </section>
  );
}
