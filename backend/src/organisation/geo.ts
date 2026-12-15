import { registerDecorator, ValidationOptions } from 'class-validator';
import { isCalendarDate } from './dates';

export type GeoJsonPoint = { type: 'Point'; coordinates: [number, number] };
export type GeoJsonPolygon = { type: 'Polygon'; coordinates: number[][][] };

const validPosition = (p: unknown): p is [number, number] =>
  Array.isArray(p) && p.length === 2 && p.every((n) => typeof n === 'number' && Number.isFinite(n)) && Math.abs(p[0]) <= 180 && Math.abs(p[1]) <= 90;

/** Point or Polygon in WGS84 (lon, lat). A polygon ring must be closed and have at least 4 positions. */
export function isGeoJson(value: unknown, type: 'Point' | 'Polygon'): boolean {
  if (typeof value !== 'object' || value === null) return false;
  const geo = value as { type?: unknown; coordinates?: unknown };
  if (geo.type !== type || !Array.isArray(geo.coordinates)) return false;
  if (type === 'Point') return validPosition(geo.coordinates);
  const rings = geo.coordinates as unknown[];
  if (rings.length === 0) return false;
  return rings.every((ring) => {
    if (!Array.isArray(ring) || ring.length < 4 || !ring.every(validPosition)) return false;
    const first = ring[0] as number[];
    const last = ring[ring.length - 1] as number[];
    return first[0] === last[0] && first[1] === last[1];
  });
}

/** class-validator decorator: the property must be a GeoJSON Point or Polygon (WGS84). */
export function IsGeoJson(type: 'Point' | 'Polygon', options?: ValidationOptions) {
  return (object: object, propertyName: string) =>
    registerDecorator({
      name: 'isGeoJson',
      target: object.constructor,
      propertyName,
      options: { message: `${propertyName} must be a GeoJSON ${type} in WGS84`, ...options },
      validator: { validate: (value: unknown) => isGeoJson(value, type) },
    });
}

/** `minLng,minLat,maxLng,maxLat` → numbers, or null when malformed. */
export function parseBbox(value: string | undefined): [number, number, number, number] | null {
  if (!value) return null;
  const parts = value.split(',').map((p) => Number(p.trim()));
  if (parts.length !== 4 || parts.some((n) => !Number.isFinite(n))) return null;
  const [minLng, minLat, maxLng, maxLat] = parts;
  if (minLng > maxLng || minLat > maxLat || Math.abs(minLng) > 180 || Math.abs(maxLng) > 180 || Math.abs(minLat) > 90 || Math.abs(maxLat) > 90) return null;
  return [minLng, minLat, maxLng, maxLat];
}

/** class-validator decorator: `YYYY-MM-DD` that is a real calendar date. */
export function IsCalendarDate(options?: ValidationOptions) {
  return (object: object, propertyName: string) =>
    registerDecorator({
      name: 'isCalendarDate',
      target: object.constructor,
      propertyName,
      options: { message: `${propertyName} must be a calendar date (YYYY-MM-DD)`, ...options },
      validator: { validate: (value: unknown) => isCalendarDate(value) },
    });
}
