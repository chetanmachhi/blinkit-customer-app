/** Same free ETA model as the backend (geo.util.ts): no routing service needed. */
const ROAD_DISTANCE_FACTOR = 1.35;
const AVG_RIDER_SPEED_KMPH = 20;

const toRad = (deg: number) => (deg * Math.PI) / 180;

export const haversineKm = (lat1: number, lng1: number, lat2: number, lng2: number): number => {
  const dLat = toRad(lat2 - lat1);
  const dLng = toRad(lng2 - lng1);
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLng / 2) ** 2;
  return 6371 * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
};

export const estimateTravelMinutes = (lat1: number, lng1: number, lat2: number, lng2: number): number =>
  Math.max(
    1,
    Math.round(((haversineKm(lat1, lng1, lat2, lng2) * ROAD_DISTANCE_FACTOR) / AVG_RIDER_SPEED_KMPH) * 60)
  );

/** Compass bearing (0 = north) from point 1 to point 2. */
export const bearingDeg = (lat1: number, lng1: number, lat2: number, lng2: number): number => {
  const y = Math.sin(toRad(lng2 - lng1)) * Math.cos(toRad(lat2));
  const x =
    Math.cos(toRad(lat1)) * Math.sin(toRad(lat2)) -
    Math.sin(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.cos(toRad(lng2 - lng1));
  return ((Math.atan2(y, x) * 180) / Math.PI + 360) % 360;
};
