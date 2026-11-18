import { describe, it, expect } from 'vitest';
import {
  emptyGlyph, addSlot, removeSlot, joinSlots, cutJoin, lineCells, applyRun, imagesOf,
  glyphToGroup, glyphFromSample, generateGlyph, scaleOf, levelOf, SAMPLES, key,
  type Glyph,
} from './glyphGrid';
import { getCirclePairsFromRelations } from '../model/types';
import { sampleCircle } from '../engine/interpolation';

const grid = (cols = 7, rows = 7): Glyph => ({ ...emptyGlyph(), cols, rows });

describe('symmetry', () => {
  it('mirrors left and right across the middle column', () => {
    const g = grid();
    addSlot(g, 'x', 2, 1);
    expect([...g.cells].sort()).toEqual(['2,1', '2,5']);
  });

  it('kaleidoscope produces eight images for a generic cell', () => {
    expect(imagesOf(grid(), 'k8', 1, 2)).toHaveLength(8);
  });

  it('square-only modes fall back to no symmetry on a non-square grid', () => {
    expect(imagesOf(grid(7, 6), 'r4', 1, 2)).toHaveLength(1);
  });

  it('joins and cuts are mirrored too', () => {
    const g = grid();
    applyRun(g, 'x', [[1, 1], [2, 2]]);
    expect(g.edges.has('1,1|2,2')).toBe(true);
    expect(g.edges.has('1,5|2,4')).toBe(true);
    cutJoin(g, 'x', [1, 1], [2, 2]);
    expect(g.edges.size).toBe(0);
  });

  it('removing a slot drops its joins and centre', () => {
    const g = grid();
    applyRun(g, 'none', [[3, 3], [3, 4]]);
    g.center = '3,3';
    removeSlot(g, 'none', 3, 3);
    expect(g.edges.size).toBe(0);
    expect(g.center).toBeNull();
  });
});

describe('editing', () => {
  it('only joins neighbouring slots', () => {
    const g = grid();
    joinSlots(g, 'none', [0, 0], [0, 2]);
    expect(g.edges.size).toBe(0);
  });

  it('snaps a line to the nearest of eight directions and stops at the edge', () => {
    const g = grid(5, 5);
    expect(lineCells(g, [0, 0], [3, 4]).map(q => key(...q))).toEqual(['0,0', '1,1', '2,2', '3,3', '4,4']);
    expect(lineCells(g, [2, 2], [2, 40])).toHaveLength(3);
  });
});

describe('sizes', () => {
  it('counts a diagonal step as two levels', () => {
    const g = grid();
    g.center = '3,3';
    expect(levelOf(g, 4, 4)).toBe(2);
    expect(levelOf(g, 3, 5)).toBe(2);
  });

  it('shrinks each level by the falloff share', () => {
    const g = glyphFromSample(SAMPLES.find(s => s.id === 'bloom')!, emptyGlyph());
    g.falloff = 50; g.curve = 0;
    expect(scaleOf(g, 3, 3)).toBe(1);
    expect(scaleOf(g, 3, 4)).toBeCloseTo(0.5);
  });
});

describe('glyphToGroup', () => {
  it('creates one circle per slot and one bridge per join', () => {
    const g = glyphFromSample(SAMPLES[0], emptyGlyph());
    const { group } = glyphToGroup(g, { width: 800, height: 600, name: 'G', color: '#fff' });
    expect(group.circles).toHaveLength(g.cells.size);
    expect(getCirclePairsFromRelations(group.circles)).toHaveLength(g.edges.size);
  });

  it('fits the mark inside the canvas', () => {
    const g = glyphFromSample(SAMPLES[0], emptyGlyph());
    const { group } = glyphToGroup(g, { width: 800, height: 600, name: 'G', color: '#fff' });
    for (const c of group.circles) {
      const s = sampleCircle(c, 0);
      expect(s.x - s.r).toBeGreaterThanOrEqual(0);
      expect(s.x + s.r).toBeLessThanOrEqual(800);
      expect(s.y - s.r).toBeGreaterThanOrEqual(0);
      expect(s.y + s.r).toBeLessThanOrEqual(600);
    }
  });

  it('bloom intro starts every slot at the origin and staggers by level', () => {
    const g = glyphFromSample(SAMPLES.find(s => s.id === 'bloom')!, emptyGlyph());
    const { group, endFrame } = glyphToGroup(g, {
      width: 800, height: 600, name: 'B', color: '#fff',
      intro: { kind: 'bloom', startFrame: 10, stagger: 4, travel: 20 },
    });
    const hub = group.circles.find(c => c.name === 'Slot 4·4')!;
    const start = sampleCircle(hub, 10);
    const moving = group.circles.filter(c => c.posKeyframes.length === 2);
    expect(moving.length).toBe(group.circles.length - 1);
    for (const c of moving) expect(c.posKeyframes[0]).toMatchObject({ x: start.x, y: start.y });
    expect(endFrame).toBe(10 + 4 * 4 + 20); // farthest ring in Bloom is level 4 (diagonal corners)
  });
});

describe('generateGlyph', () => {
  it('respects the symmetry it was asked for', () => {
    let seed = 7;
    const rand = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
    const g = generateGlyph(grid(), 'x', rand);
    expect(g.cells.size).toBeGreaterThan(0);
    for (const k of g.cells) {
      const [r, c] = k.split(',').map(Number);
      expect(g.cells.has(key(r, 6 - c))).toBe(true);
    }
  });
});
