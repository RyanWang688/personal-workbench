import test from 'node:test';
import assert from 'node:assert/strict';

import {
  GEO_SHAPES,
  GEO_SHAPE_GROUPS,
  SHAPES_COLLECTION_ICON,
  geoShapeById,
  isGeoShape,
  isSvgGeoShape,
  geoShapeSvgInner,
  geoShapesInGroup,
  shapeEdgeScale,
  renderMiniGeoShapeSVG,
} from '../shapes.js';

test('GEO_SHAPES catalog defines 16 unique shapes across basic and flow groups', () => {
  assert.equal(GEO_SHAPES.length, 16);
  const ids = new Set(GEO_SHAPES.map((s) => s.id));
  assert.equal(ids.size, 16);
  assert.ok(SHAPES_COLLECTION_ICON.includes('<circle'));

  for (const grp of GEO_SHAPE_GROUPS) {
    const items = geoShapesInGroup(grp.id);
    assert.equal(items.length, 8, `分组 ${grp.id} 应包含 8 种图形`);
  }

  for (const s of GEO_SHAPES) {
    assert.ok(s.w > 80 && s.h > 80);
    assert.ok(s.label.length > 0);
    assert.ok(s.iconInner.includes('<'));
    assert.equal(isGeoShape(s.id), true);
    assert.equal(geoShapeById(s.id)?.id, s.id);
    if (s.renderKind === 'svg') {
      assert.equal(isSvgGeoShape(s.id), true);
      assert.ok(geoShapeSvgInner(s.id).includes('vector-effect="non-scaling-stroke"'), `${s.id} 必须开启 non-scaling-stroke 保证缩放与虚线框一致`);
    }
  }
});

test('shapeEdgeScale computes accurate boundary intersections for polygons, ellipses, diamonds, and clouds', () => {
  // 菱形 45° 斜边交点应等于矩形边界的一半 (1 / (1 + 1) = 0.5)
  const kDiamond = shapeEdgeScale('diamond', 100, 100, 100, 100);
  assert.ok(Math.abs(kDiamond - 0.5) < 1e-6);

  // 圆形 45° 交点应等于 1 / sqrt(2) ≈ 0.7071
  const kCircle = shapeEdgeScale('ellipse', 100, 100, 100, 100);
  assert.ok(Math.abs(kCircle - Math.SQRT1_2) < 1e-4);

  // 正向三角形水平向右发射 (dx=100, dy=0) 应命中斜腰中点 (x ≈ 50 => k ≈ 0.5)，而非矩形右边界 1.0
  const kTriRight = shapeEdgeScale('triangle', 100, 0, 100, 100);
  assert.ok(kTriRight > 0.45 && kTriRight < 0.55, `triangle right edge scale expected ~0.5, got ${kTriRight}`);

  // 六边形水平向右发射命中右顶点 (k ≈ 1.0)，向上发射命中顶边 (k ≈ 1.0)
  const kHexRight = shapeEdgeScale('hexagon', 100, 0, 100, 100);
  assert.ok(Math.abs(kHexRight - 1) < 0.02);

  // 任意角度对所有 16 种图形均返回有限正数比例
  for (const s of GEO_SHAPES) {
    for (let deg = 0; deg < 360; deg += 30) {
      const rad = (deg * Math.PI) / 180;
      const k = shapeEdgeScale(s.id, Math.cos(rad) * 120, Math.sin(rad) * 120, 90, 70);
      assert.ok(Number.isFinite(k) && k > 0, `${s.id} at ${deg}° produced invalid k=${k}`);
    }
  }
});

test('renderMiniGeoShapeSVG produces valid SVG elements for every shape in thumbnails and templates', () => {
  for (const s of GEO_SHAPES) {
    const svg = renderMiniGeoShapeSVG(
      { t: s.id, x: 10, y: 20, w: 160, h: 120 },
      { fill: '#d4e5ff', stroke: '#5788d8', sw: 1 },
    );
    assert.ok(/^<(rect|ellipse|polygon|path)\b/.test(svg), `${s.id} thumbnail SVG invalid: ${svg}`);
    assert.ok(svg.includes('fill="#d4e5ff"'));
  }
});
