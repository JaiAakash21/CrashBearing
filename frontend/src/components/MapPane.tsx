"use client";

import { useEffect, useRef } from "react";
import L from "leaflet";
import "leaflet/dist/leaflet.css";
import type { CandidateView } from "@/lib/adapt";
import type { Dataset, Edge, Point } from "@/lib/types";
import { edgeLabel } from "@/lib/format";

interface Props {
  dataset: Dataset;
  region: string | null;
  callerPosition: Point | null;
  callerRadius: number | null;
  candidates: CandidateView[];
  selectedEdgeId: string | null;
  placing: boolean;
  onPlace: (p: Point) => void;
  onSelectCandidate: (edgeId: string) => void;
}

const COLORS = {
  base: "#8C968F",
  lead: "#0E6B68",
  alt: "#B26A12",
  caller: "#2F5DA8",
  grid: "#D5DACE",
};

const ll = (x: number, y: number): L.LatLngTuple => [y, x];

function heading(g: Point[]): number {
  const a = g[Math.max(0, Math.floor(g.length / 2) - 1)];
  const b = g[Math.floor(g.length / 2)] ?? g[g.length - 1];
  return (Math.atan2(b.y - a.y, b.x - a.x) * 180) / Math.PI;
}

function midpoint(g: Point[]): [number, number] {
  const a = g[0];
  const b = g[g.length - 1];
  return [(a.x + b.x) / 2, (a.y + b.y) / 2];
}

function edgesInRegion(dataset: Dataset, region: string | null): Edge[] {
  const known = region && dataset.edges.some((e) => e.region === region);
  return known ? dataset.edges.filter((e) => e.region === region) : dataset.edges;
}

export default function MapPane(props: Props) {
  const { dataset, region, callerPosition, callerRadius, candidates, selectedEdgeId, placing, onPlace, onSelectCandidate } = props;
  const host = useRef<HTMLDivElement | null>(null);
  const map = useRef<L.Map | null>(null);
  const layer = useRef<L.LayerGroup | null>(null);
  const placingRef = useRef(placing);
  const onPlaceRef = useRef(onPlace);
  const lastFit = useRef<string>("");

  useEffect(() => {
    placingRef.current = placing;
    onPlaceRef.current = onPlace;
    if (host.current) host.current.style.cursor = placing ? "crosshair" : "";
  }, [placing, onPlace]);

  // Create the map once. CRS.Simple = flat metric plane; no tiles are requested.
  useEffect(() => {
    if (!host.current || map.current) return;
    const m = L.map(host.current, {
      crs: L.CRS.Simple,
      minZoom: -5,
      maxZoom: 2,
      zoomSnap: 0.25,
      attributionControl: false,
    });
    m.on("click", (ev: L.LeafletMouseEvent) => {
      if (placingRef.current) onPlaceRef.current({ x: Math.round(ev.latlng.lng), y: Math.round(ev.latlng.lat) });
    });
    layer.current = L.layerGroup().addTo(m);
    map.current = m;
    return () => {
      m.remove();
      map.current = null;
      layer.current = null;
    };
  }, []);

  useEffect(() => {
    const m = map.current;
    const g = layer.current;
    if (!m || !g) return;
    g.clearLayers();
    const edges = edgesInRegion(dataset, region);
    const ids = new Set(edges.map((e) => e.id));
    const byEdge = new Map(dataset.edges.map((e) => [e.id, e]));

    const xs = edges.flatMap((e) => e.geometry.map((p) => p.x));
    const ys = edges.flatMap((e) => e.geometry.map((p) => p.y));
    const spanX = Math.max(...xs) - Math.min(...xs);
    const spanY = Math.max(...ys) - Math.min(...ys);
    const pad = Math.max(80, Math.min(350, Math.round(Math.max(spanX, spanY) * 0.28)));
    const bounds = L.latLngBounds(
      ll(Math.min(...xs) - pad, Math.min(...ys) - pad),
      ll(Math.max(...xs) + pad, Math.max(...ys) + pad),
    );

    // Reference grid every 500 m, labelled every 1000 m, so distances stay readable without tiles.
    for (let gx = Math.ceil(bounds.getWest() / 500) * 500; gx <= bounds.getEast(); gx += 500) {
      L.polyline([ll(gx, bounds.getSouth()), ll(gx, bounds.getNorth())], { color: COLORS.grid, weight: 1, interactive: false }).addTo(g);
      if (gx % 1000 === 0)
        L.marker(ll(gx, bounds.getSouth()), {
          interactive: false,
          icon: L.divIcon({ className: "grid-label", html: `${gx / 1000} km`, iconSize: [40, 14], iconAnchor: [20, -2] }),
        }).addTo(g);
    }
    for (let gy = Math.ceil(bounds.getSouth() / 500) * 500; gy <= bounds.getNorth(); gy += 500) {
      L.polyline([ll(bounds.getWest(), gy), ll(bounds.getEast(), gy)], { color: COLORS.grid, weight: 1, interactive: false }).addTo(g);
      if (gy % 1000 === 0)
        L.marker(ll(bounds.getWest(), gy), {
          interactive: false,
          icon: L.divIcon({ className: "grid-label", html: `${gy / 1000} km`, iconSize: [40, 14], iconAnchor: [-2, 7] }),
        }).addTo(g);
    }

    const candByEdge = new Map(candidates.map((c) => [c.edge_id, c]));
    const topScore = candidates.length ? Math.max(...candidates.map((c) => c.score)) : null;

    // Base segments (not candidates)
    for (const e of edges) {
      if (candByEdge.has(e.id)) continue;
      const pl = L.polyline(e.geometry.map((p) => ll(p.x, p.y)), {
        color: COLORS.base,
        weight: 3,
        opacity: 0.85,
        dashArray: e.direction === "unknown" ? "2 7" : e.connector ? "6 4" : undefined,
      }).addTo(g);
      pl.bindTooltip(`${edgeLabel(e, e.id)} (${e.id})${e.direction === "unknown" ? "; direction unknown in map" : ""}${e.access !== "allowed" ? `; access ${e.access}` : ""}`, { sticky: true });
    }

    // Direction arrows where direction is known
    for (const e of edges) {
      if (e.direction === "unknown") continue;
      const [mx, my] = midpoint(e.geometry);
      const deg = heading(e.geometry);
      L.marker(ll(mx, my), {
        interactive: false,
        icon: L.divIcon({
          className: "dir-arrow",
          html: `<span style="transform:rotate(${-deg}deg)">\u27A4</span>`,
          iconSize: [18, 18],
          iconAnchor: [9, 9],
        }),
      }).addTo(g);
    }

    // Candidate segments, drawn on top. Rank badge ties the map to the list.
    for (const c of candidates) {
      const e = byEdge.get(c.edge_id);
      if (!e || !ids.has(e.id)) continue;
      const leading = c.score === topScore;
      const selected = c.edge_id === selectedEdgeId;
      if (selected)
        L.polyline(e.geometry.map((p) => ll(p.x, p.y)), { color: "#17262E", weight: 15, opacity: 0.9, interactive: false }).addTo(g);
      const pl = L.polyline(e.geometry.map((p) => ll(p.x, p.y)), {
        color: leading ? COLORS.lead : COLORS.alt,
        weight: leading ? 9 : 7,
        opacity: 1,
        lineCap: "butt",
        dashArray: leading ? undefined : "14 6",
      }).addTo(g);
      pl.bindTooltip(`Candidate ${c.rank}: ${edgeLabel(e, e.id)}`, { sticky: true });
      pl.on("click", (ev) => {
        L.DomEvent.stopPropagation(ev);
        onSelectCandidate(c.edge_id);
      });
      const a = e.geometry[0];
      const b = e.geometry[e.geometry.length - 1];
      const bx = e.connector ? a.x : Math.min(a.x, b.x) + Math.abs(b.x - a.x) * 0.15;
      const by = e.connector ? (a.y + b.y) / 2 : a.y;
      const side = e.direction === "westbound" || e.direction === "southbound" ? -1 : 1;
      const offY = e.connector ? 0 : side * -32;
      const offX = e.connector ? -28 : 0;
      L.marker(ll(bx, by), {
        icon: L.divIcon({
          className: "rank-badge-wrap",
          html: `<span class="rank-badge ${leading ? "lead" : "alt"}">${c.rank}</span>`,
          iconSize: [26, 26],
          iconAnchor: [13 + offX, 13 + offY],
        }),
        keyboard: false,
      })
        .on("click", () => onSelectCandidate(c.edge_id))
        .addTo(g);
    }

    // Landmarks
    const shownLandmarks = (dataset.landmarks ?? [])
      .filter((lm) => !(region && lm.region !== region && edges !== dataset.edges))
      .sort((a, b) => a.point.x - b.point.x);
    shownLandmarks.forEach((lm, i) => {
      L.marker(ll(lm.point.x, lm.point.y), {
        interactive: false,
        icon: L.divIcon({ className: "landmark-pin", html: "<i></i>", iconSize: [10, 10], iconAnchor: [5, 5] }),
      })
        .bindTooltip(lm.label, { permanent: true, direction: i % 2 === 0 ? "top" : "bottom", offset: [0, i % 2 === 0 ? -6 : 6], className: "landmark-tip" })
        .addTo(g);
    });

    // Caller: pin + reported radius. This is the handset, never the crash location.
    if (callerPosition) {
      if (callerRadius !== null && callerRadius > 0)
        L.circle(ll(callerPosition.x, callerPosition.y), {
          radius: callerRadius,
          color: COLORS.caller,
          weight: 2,
          dashArray: "5 5",
          fillColor: COLORS.caller,
          fillOpacity: 0.1,
          interactive: false,
        }).addTo(g);
      L.marker(ll(callerPosition.x, callerPosition.y), {
        interactive: false,
        icon: L.divIcon({ className: "caller-pin-wrap", html: '<span class="caller-pin" title="Caller handset"></span>', iconSize: [22, 22], iconAnchor: [11, 11] }),
      }).addTo(g);
    }

    const key = region ?? "all";
    if (lastFit.current !== key) {
      m.fitBounds(bounds);
      lastFit.current = key;
    }
  }, [dataset, region, callerPosition, callerRadius, candidates, selectedEdgeId, onSelectCandidate]);

  return <div ref={host} className="map-host" role="img" aria-label="Offline road map with caller position and candidate road segments. A text list of candidates is available beside the map." />;
}
