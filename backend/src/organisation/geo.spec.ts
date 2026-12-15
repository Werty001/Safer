import { isCalendarDate, plannedEndIsValid, todayInBuenosAires } from './dates';
import { isGeoJson, parseBbox } from './geo';
import { nestAreas } from './organisation.service';

describe('isGeoJson', () => {
  it('accepts a WGS84 point and a closed polygon', () => {
    expect(isGeoJson({ type: 'Point', coordinates: [-58.38, -34.6] }, 'Point')).toBe(true);
    expect(isGeoJson({ type: 'Polygon', coordinates: [[[0, 0], [1, 0], [1, 1], [0, 0]]] }, 'Polygon')).toBe(true);
  });

  it('rejects wrong types, out-of-range coordinates, open rings and junk', () => {
    expect(isGeoJson({ type: 'Point', coordinates: [200, 0] }, 'Point')).toBe(false);
    expect(isGeoJson({ type: 'Point', coordinates: [0, 91] }, 'Point')).toBe(false);
    expect(isGeoJson({ type: 'Point', coordinates: [0] }, 'Point')).toBe(false);
    expect(isGeoJson({ type: 'LineString', coordinates: [[0, 0], [1, 1]] }, 'Point')).toBe(false);
    expect(isGeoJson({ type: 'Point', coordinates: [0, 0] }, 'Polygon')).toBe(false);
    expect(isGeoJson({ type: 'Polygon', coordinates: [[[0, 0], [1, 0], [1, 1], [2, 2]]] }, 'Polygon')).toBe(false);
    expect(isGeoJson({ type: 'Polygon', coordinates: [[[0, 0], [1, 0], [0, 0]]] }, 'Polygon')).toBe(false);
    expect(isGeoJson(null, 'Point')).toBe(false);
    expect(isGeoJson('x', 'Point')).toBe(false);
  });
});

describe('parseBbox', () => {
  it('parses minLng,minLat,maxLng,maxLat', () => {
    expect(parseBbox('-59,-35,-58,-34')).toEqual([-59, -35, -58, -34]);
  });
  it('rejects malformed boxes', () => {
    expect(parseBbox(undefined)).toBeNull();
    expect(parseBbox('1,2,3')).toBeNull();
    expect(parseBbox('a,b,c,d')).toBeNull();
    expect(parseBbox('10,0,5,1')).toBeNull();
    expect(parseBbox('0,0,181,1')).toBeNull();
  });
});

describe('dates', () => {
  it('validates calendar dates', () => {
    expect(isCalendarDate('2026-12-10')).toBe(true);
    expect(isCalendarDate('2026-02-30')).toBe(false);
    expect(isCalendarDate('10/12/2026')).toBe(false);
  });

  it('planned end must not be before start', () => {
    expect(plannedEndIsValid('2026-12-10', '2026-12-10')).toBe(true);
    expect(plannedEndIsValid('2026-12-10', '2026-12-09')).toBe(false);
  });

  it('computes today in Buenos Aires (UTC-3)', () => {
    expect(todayInBuenosAires(new Date('2026-12-11T01:00:00Z'))).toBe('2026-12-10');
    expect(todayInBuenosAires(new Date('2026-12-11T03:00:00Z'))).toBe('2026-12-11');
  });
});

describe('nestAreas', () => {
  it('nests children under their parent and keeps orphans as roots', () => {
    const tree = nestAreas([
      { id: 'a', parent_area_id: null },
      { id: 'b', parent_area_id: 'a' },
      { id: 'c', parent_area_id: 'b' },
      { id: 'd', parent_area_id: 'missing' },
    ]);
    expect(tree.map((n) => n.id)).toEqual(['a', 'd']);
    expect(tree[0].children[0].children[0].id).toBe('c');
  });
});
