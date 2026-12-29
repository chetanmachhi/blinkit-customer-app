import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { StyleSheet, TouchableOpacity, View } from "react-native";
import {
  Camera,
  Map as MapView,
  Marker,
  type CameraRef,
  type LngLat,
  type LngLatBounds,
} from "@maplibre/maplibre-react-native";
import Svg, { Path } from "react-native-svg";
import { Home, LocateFixed, Store } from "lucide-react-native";
import { RiderLocation } from "../../api/types";
import { colors, radii, shadows } from "../../config/theme";
import { bearingDeg } from "../../utils/liveGeo";
import { AppText } from "../common/AppText";

/** Free, key-less vector tiles (OpenFreeMap). Swap here to self-host later. */
const MAP_STYLE_URL = "https://tiles.openfreemap.org/styles/liberty";
/** Longest glide between two fixes (the rider app sends one every ~10 s). */
const MAX_GLIDE_MS = 10000;
/** ~30 fps is plenty for a marker moving at street speed. */
const FRAME_MS = 33;
const FIT_PADDING = { top: 56, right: 48, bottom: 48, left: 48 };

interface Point {
  lat: number;
  lng: number;
}

interface Props {
  store: (Point & { name: string }) | null;
  drop: Point | null;
  rider: RiderLocation | null;
  height?: number;
  /** Short status note shown as a pill at the top-left of the map. */
  caption?: string;
}

/**
 * Moves smoothly from the previous fix to the next one over the time
 * between the two fixes, so 10-second updates look like continuous motion.
 */
const useGlidingPosition = (target: RiderLocation | null): { lngLat: LngLat; heading: number } | null => {
  const [state, setState] = useState<{ lngLat: LngLat; heading: number } | null>(
    target ? { lngLat: [target.lng, target.lat], heading: target.heading ?? 0 } : null
  );
  const currentRef = useRef(state);
  currentRef.current = state;
  const lastFixAtRef = useRef(target ? Date.parse(target.at) : 0);

  useEffect(() => {
    if (!target) return;
    const fixAt = Date.parse(target.at);
    const from = currentRef.current?.lngLat;
    const to: LngLat = [target.lng, target.lat];

    if (!from) {
      lastFixAtRef.current = fixAt;
      setState({ lngLat: to, heading: target.heading ?? 0 });
      return;
    }
    if (fixAt <= lastFixAtRef.current) return;

    const duration = Math.min(Math.max(fixAt - lastFixAtRef.current, 300), MAX_GLIDE_MS);
    lastFixAtRef.current = fixAt;
    const moved = from[0] !== to[0] || from[1] !== to[1];
    const heading =
      target.heading ?? (moved ? bearingDeg(from[1], from[0], to[1], to[0]) : currentRef.current?.heading ?? 0);

    const start = Date.now();
    const timer = setInterval(() => {
      const t = Math.min(1, (Date.now() - start) / duration);
      setState({
        lngLat: [from[0] + (to[0] - from[0]) * t, from[1] + (to[1] - from[1]) * t],
        heading,
      });
      if (t >= 1) clearInterval(timer);
    }, FRAME_MS);
    return () => clearInterval(timer);
  }, [target]);

  return state;
};

const boundsOf = (points: Point[]): LngLatBounds | null => {
  if (points.length === 0) return null;
  const lngs = points.map((p) => p.lng);
  const lats = points.map((p) => p.lat);
  return [Math.min(...lngs), Math.min(...lats), Math.max(...lngs), Math.max(...lats)];
};

/**
 * Customer view: store and home pins for the whole active order, plus the
 * rider gliding towards the drop point once they are out for delivery.
 */
export const LiveTrackingMap: React.FC<Props> = ({ store, drop, rider, height = 260, caption }) => {
  const cameraRef = useRef<CameraRef>(null);
  const followRef = useRef(true);
  const glide = useGlidingPosition(rider);
  const hasRider = !!rider;

  // Keep rider and drop in view (the store is context, not the focus).
  const focusPoints = useMemo<Point[]>(() => {
    const pts: Point[] = [];
    if (rider) pts.push({ lat: rider.lat, lng: rider.lng });
    if (drop) pts.push(drop);
    if (pts.length < 2 && store) pts.push(store);
    return pts;
  }, [rider, drop, store]);

  const initialBounds = useMemo(() => boundsOf(focusPoints), [focusPoints]);

  const fit = useCallback(() => {
    const bounds = boundsOf(focusPoints);
    if (!bounds) return;
    cameraRef.current?.fitBounds(bounds, { padding: FIT_PADDING, duration: 600, easing: "ease" });
  }, [focusPoints]);

  // Re-fit when the rider first appears, and on later fixes unless the user panned.
  useEffect(() => {
    if (hasRider && followRef.current) fit();
  }, [hasRider, fit]);

  return (
    <View style={[styles.container, { height }]}>
      <MapView
        style={StyleSheet.absoluteFill}
        mapStyle={MAP_STYLE_URL}
        logo={false}
        compass={false}
        touchPitch={false}
        touchRotate={false}
        onRegionWillChange={(e) => {
          if (e.nativeEvent.userInteraction) followRef.current = false;
        }}
      >
        <Camera
          ref={cameraRef}
          maxZoom={17}
          initialViewState={
            initialBounds
              ? { bounds: initialBounds, padding: FIT_PADDING }
              : { center: [77.5946, 12.9716], zoom: 12 }
          }
        />

        {store ? (
          <Marker id="store" lngLat={[store.lng, store.lat]}>
            <View style={[styles.pin, styles.storePin]}>
              <Store size={14} color={colors.white} />
            </View>
          </Marker>
        ) : null}

        {drop ? (
          <Marker id="drop" lngLat={[drop.lng, drop.lat]}>
            <View style={[styles.pin, styles.dropPin]}>
              <Home size={14} color={colors.white} />
            </View>
          </Marker>
        ) : null}

        {glide ? (
          <Marker id="rider" lngLat={glide.lngLat}>
            <View style={styles.riderPin}>
              <Svg
                width={18}
                height={18}
                viewBox="0 0 24 24"
                style={{ transform: [{ rotate: `${Math.round(glide.heading)}deg` }] }}
              >
                <Path d="M12 2 19 20 12 16 5 20Z" fill={colors.white} />
              </Svg>
            </View>
          </Marker>
        ) : null}
      </MapView>

      {caption ? (
        <View style={styles.caption} pointerEvents="none">
          <AppText variant="xs" weight="semibold" color={colors.text}>
            {caption}
          </AppText>
        </View>
      ) : null}

      <TouchableOpacity
        style={styles.recenter}
        onPress={() => {
          followRef.current = true;
          fit();
        }}
        accessibilityLabel="Recenter map"
      >
        <LocateFixed size={14} color={colors.text} />
        <AppText variant="xs" weight="semibold" color={colors.text} style={styles.recenterText}>
          Recenter
        </AppText>
      </TouchableOpacity>
    </View>
  );
};

const styles = StyleSheet.create({
  container: {
    borderRadius: radii.md,
    overflow: "hidden",
    backgroundColor: colors.borderLight,
  },
  pin: {
    width: 28,
    height: 28,
    borderRadius: 14,
    alignItems: "center",
    justifyContent: "center",
    borderWidth: 2,
    borderColor: colors.white,
    ...shadows.subtle,
  },
  storePin: { backgroundColor: colors.text },
  dropPin: { backgroundColor: colors.danger },
  riderPin: {
    width: 36,
    height: 36,
    borderRadius: 18,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: colors.primary,
    borderWidth: 2,
    borderColor: colors.white,
    ...shadows.subtle,
  },
  recenter: {
    position: "absolute",
    left: 10,
    bottom: 10,
    flexDirection: "row",
    alignItems: "center",
    backgroundColor: "rgba(255,255,255,0.95)",
    borderRadius: radii.sm,
    paddingHorizontal: 8,
    paddingVertical: 4,
    ...shadows.subtle,
  },
  recenterText: { marginLeft: 4 },
  caption: {
    position: "absolute",
    top: 10,
    left: 10,
    maxWidth: "80%",
    backgroundColor: "rgba(255,255,255,0.95)",
    borderRadius: radii.full,
    paddingHorizontal: 10,
    paddingVertical: 4,
    ...shadows.subtle,
  },
});
