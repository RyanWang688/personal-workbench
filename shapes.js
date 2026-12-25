// 画布几何与流程图图形库（统一管理 16 种图形定义、矢量轮廓、拖拽虚线预览、缩略图与连线边界交点）

export const GEO_SHAPE_GROUPS = [
  { id: 'basic', label: '基础图形' },
  { id: 'flow', label: '流程与标注' },
];

// 工具栏「图形集合」聚合图标（方 + 三角 + 圆 + 菱形 四象限组合，一眼可辨）
export const SHAPES_COLLECTION_ICON = `
  <rect x="3.2" y="3.2" width="7.4" height="7.4" rx="1.5"/>
  <path d="M17.3 3.1 21.3 10.6H13.3Z"/>
  <circle cx="6.9" cy="17.3" r="3.9"/>
  <path d="M17.3 13.1 21.4 17.3 17.3 21.5 13.2 17.3Z"/>
`;

export const GEO_SHAPES = [
  // ---- 基础图形 (8) ----
  {
    id: 'rect',
    group: 'basic',
    label: '矩形',
    key: 'R',
    w: 200, h: 120, fill: 4, fs: 16, al: 'center',
    pad: '14px 16px',
    padRatio: 0.24,
    renderKind: 'div',
    hint: '点击放置矩形，或拖出大小（Shift 画正方形）',
    iconInner: '<rect x="3.5" y="5.5" width="17" height="13" rx="1.6"/>',
  },
  {
    id: 'round',
    group: 'basic',
    label: '圆角矩形',
    key: '',
    w: 200, h: 120, fill: 5, fs: 16, al: 'center',
    pad: '14px 18px',
    padRatio: 0.24,
    renderKind: 'div',
    hint: '点击放置圆角矩形，或拖出大小（Shift 画等宽圆角框）',
    iconInner: '<rect x="3.5" y="5.5" width="17" height="13" rx="5.5"/>',
  },
  {
    id: 'ellipse',
    group: 'basic',
    label: '圆形',
    key: 'O',
    w: 160, h: 160, fill: 2, fs: 16, al: 'center',
    pad: '14% 16%',
    padRatio: 0.3,
    renderKind: 'div',
    proportionalResize: true,
    hint: '点击放置圆形，或拖出大小（Shift 画正圆）',
    iconInner: '<circle cx="12" cy="12" r="8.2"/>',
  },
  {
    id: 'diamond',
    group: 'basic',
    label: '菱形',
    key: 'D',
    w: 180, h: 140, fill: 3, fs: 16, al: 'center',
    pad: '22% 24%',
    padRatio: 0.5,
    renderKind: 'svg',
    hint: '点击放置菱形，或拖出大小（Shift 画等宽菱形）',
    iconInner: '<path d="M12 3.2 20.8 12 12 20.8 3.2 12Z"/>',
    poly: [[50, 1.5], [98.5, 50], [50, 98.5], [1.5, 50]],
    svgInner: '<polygon points="50,1.5 98.5,50 50,98.5 1.5,50" vector-effect="non-scaling-stroke"/>',
  },
  {
    id: 'triangle',
    group: 'basic',
    label: '三角形',
    key: '',
    w: 176, h: 152, fill: 0, fs: 16, al: 'center',
    pad: '34% 22% 10%',
    padRatio: 0.52,
    renderKind: 'svg',
    hint: '点击放置三角形，或拖出大小（Shift 画等边比例）',
    iconInner: '<path d="M12 3.8 20.8 19.5H3.2Z"/>',
    poly: [[50, 2], [98, 97.5], [2, 97.5]],
    svgInner: '<polygon points="50,2 98,97.5 2,97.5" vector-effect="non-scaling-stroke"/>',
  },
  {
    id: 'pentagon',
    group: 'basic',
    label: '五边形',
    key: '',
    w: 172, h: 162, fill: 1, fs: 16, al: 'center',
    pad: '22% 18% 12%',
    padRatio: 0.36,
    renderKind: 'svg',
    proportionalResize: true,
    hint: '点击放置五边形，或拖出大小（Shift 等比缩放）',
    iconInner: '<path d="M12 3.3 20.6 9.6 17.3 19.8H6.7L3.4 9.6Z"/>',
    poly: [[50, 2], [98, 38], [80, 97.5], [20, 97.5], [2, 38]],
    svgInner: '<polygon points="50,2 98,38 80,97.5 20,97.5 2,38" vector-effect="non-scaling-stroke"/>',
  },
  {
    id: 'hexagon',
    group: 'basic',
    label: '六边形',
    key: '',
    w: 196, h: 140, fill: 4, fs: 16, al: 'center',
    pad: '12% 19%',
    padRatio: 0.28,
    renderKind: 'svg',
    hint: '点击放置六边形，或拖出大小',
    iconInner: '<path d="M7.2 4.5h9.6L21.2 12l-4.4 7.5H7.2L2.8 12Z"/>',
    poly: [[22, 2], [78, 2], [98.5, 50], [78, 98], [22, 98], [1.5, 50]],
    svgInner: '<polygon points="22,2 78,2 98.5,50 78,98 22,98 1.5,50" vector-effect="non-scaling-stroke"/>',
  },
  {
    id: 'star',
    group: 'basic',
    label: '五角星',
    key: '',
    w: 176, h: 176, fill: 0, fs: 15, al: 'center',
    pad: '30% 26% 24%',
    padRatio: 0.56,
    renderKind: 'svg',
    proportionalResize: true,
    hint: '点击放置五角星，或拖出大小（Shift 画正五角星）',
    iconInner: '<path d="m12 3.2 2.7 5.8 6.3.7-4.7 4.3 1.3 6.2L12 17l-5.6 3.2 1.3-6.2-4.7-4.3 6.3-.7Z"/>',
    poly: [[50, 2], [63, 36], [98, 38], [71, 60], [80, 96], [50, 76], [20, 96], [29, 60], [2, 38], [37, 36]],
    svgInner: '<polygon points="50,2 63,36 98,38 71,60 80,96 50,76 20,96 29,60 2,38 37,36" vector-effect="non-scaling-stroke"/>',
  },

  // ---- 流程与标注 (8) ----
  {
    id: 'parallelogram',
    group: 'flow',
    label: '平行四边形',
    key: '',
    w: 210, h: 120, fill: 5, fs: 16, al: 'center',
    pad: '12% 19%',
    padRatio: 0.26,
    renderKind: 'svg',
    hint: '点击放置平行四边形（数据输入/输出），或拖出大小',
    iconInner: '<path d="M6.8 5.5h13.7l-3.3 13H3.5Z"/>',
    poly: [[18, 2], [98.5, 2], [82, 98], [1.5, 98]],
    svgInner: '<polygon points="18,2 98.5,2 82,98 1.5,98" vector-effect="non-scaling-stroke"/>',
  },
  {
    id: 'trapezoid',
    group: 'flow',
    label: '梯形',
    key: '',
    w: 204, h: 120, fill: 2, fs: 16, al: 'center',
    pad: '14% 19% 10%',
    padRatio: 0.28,
    renderKind: 'svg',
    hint: '点击放置梯形，或拖出大小',
    iconInner: '<path d="M7.2 5.5h9.6l3.7 13H3.5Z"/>',
    poly: [[18, 2], [82, 2], [98.5, 98], [1.5, 98]],
    svgInner: '<polygon points="18,2 82,2 98.5,98 1.5,98" vector-effect="non-scaling-stroke"/>',
  },
  {
    id: 'cylinder',
    group: 'flow',
    label: '数据库',
    key: '',
    w: 164, h: 172, fill: 4, fs: 15, al: 'center',
    pad: '25% 12% 12%',
    padRatio: 0.36,
    renderKind: 'svg',
    hint: '点击放置数据库圆柱，或拖出大小',
    iconInner: '<ellipse cx="12" cy="6.5" rx="7.2" ry="2.8"/><path d="M4.8 6.5v11c0 1.6 3.2 2.8 7.2 2.8s7.2-1.2 7.2-2.8v-11"/>',
    svgInner: '<path d="M 2,15 A 48,13.5 0 0,1 98,15 L 98,85 A 48,13.5 0 0,1 2,85 Z" vector-effect="non-scaling-stroke"/><path class="sh-detail" d="M 2,15 A 48,13.5 0 0,0 98,15" vector-effect="non-scaling-stroke"/>',
    miniPath: (x, y, w, h) => {
      const rx = (w * 0.48).toFixed(1), ry = (h * 0.135).toFixed(1);
      const x1 = (x + w * 0.02).toFixed(1), x2 = (x + w * 0.98).toFixed(1);
      const y1 = (y + h * 0.15).toFixed(1), y2 = (y + h * 0.85).toFixed(1);
      return `M ${x1},${y1} A ${rx},${ry} 0 0,1 ${x2},${y1} L ${x2},${y2} A ${rx},${ry} 0 0,1 ${x1},${y2} Z`;
    },
  },
  {
    id: 'document',
    group: 'flow',
    label: '文档',
    key: '',
    w: 196, h: 144, fill: 5, fs: 16, al: 'center',
    pad: '12% 13% 18%',
    padRatio: 0.3,
    renderKind: 'svg',
    hint: '点击放置流程文档图形，或拖出大小',
    iconInner: '<path d="M4.2 4.5h15.6v12.8c-3.8-1.9-11.6 2.8-15.6.5Z"/>',
    svgInner: '<path d="M 2,2 L 98,2 L 98,83 C 74,71 26,99 2,85 Z" vector-effect="non-scaling-stroke"/>',
    miniPath: (x, y, w, h) => {
      const p = (px, py) => `${(x + w * px).toFixed(1)},${(y + h * py).toFixed(1)}`;
      return `M ${p(0.02, 0.02)} L ${p(0.98, 0.02)} L ${p(0.98, 0.83)} C ${p(0.74, 0.71)} ${p(0.26, 0.99)} ${p(0.02, 0.85)} Z`;
    },
  },
  {
    id: 'cloud',
    group: 'flow',
    label: '云朵',
    key: '',
    w: 224, h: 150, fill: 4, fs: 16, al: 'center',
    pad: '22% 18% 15%',
    padRatio: 0.36,
    renderKind: 'svg',
    rayEllipse: true,
    hint: '点击放置云朵图形，或拖出大小',
    iconInner: '<path d="M6.8 18.5a4.2 4.2 0 0 1-.6-8.3A5.5 5.5 0 0 1 16.9 9a3.8 3.8 0 0 1 1.3 7.4H6.8Z"/>',
    svgInner: '<path d="M 24,87 C 10,87 2,76 2,63 C 2,51 10,41 21,39 C 24,20 39,8 56,10 C 70,11 81,21 84,35 C 93,38 98,47 98,59 C 98,74 87,87 73,87 Z" vector-effect="non-scaling-stroke"/>',
    miniPath: (x, y, w, h) => {
      const p = (px, py) => `${(x + w * px).toFixed(1)},${(y + h * py).toFixed(1)}`;
      return `M ${p(0.24, 0.87)} C ${p(0.10, 0.87)} ${p(0.02, 0.76)} ${p(0.02, 0.63)} C ${p(0.02, 0.51)} ${p(0.10, 0.41)} ${p(0.21, 0.39)} C ${p(0.24, 0.20)} ${p(0.39, 0.08)} ${p(0.56, 0.10)} C ${p(0.70, 0.11)} ${p(0.81, 0.21)} ${p(0.84, 0.35)} C ${p(0.93, 0.38)} ${p(0.98, 0.47)} ${p(0.98, 0.59)} C ${p(0.98, 0.74)} ${p(0.87, 0.87)} ${p(0.73, 0.87)} Z`;
    },
  },
  {
    id: 'bubble',
    group: 'flow',
    label: '对话气泡',
    key: '',
    w: 210, h: 148, fill: 1, fs: 16, al: 'center',
    pad: '10% 13% 24%',
    padRatio: 0.34,
    renderKind: 'svg',
    hint: '点击放置对话气泡，或拖出大小',
    iconInner: '<path d="M5.5 4.5h13A2 2 0 0 1 20.5 6.5v8a2 2 0 0 1-2 2H10l-4.2 3.3.7-3.3h-1a2 2 0 0 1-2-2v-8a2 2 0 0 1 2-2Z"/>',
    svgInner: '<path d="M 13,3 L 87,3 Q 98,3 98,15 L 98,67 Q 98,79 87,79 L 39,79 L 18,97 L 23,79 L 13,79 Q 2,79 2,67 L 2,15 Q 2,3 13,3 Z" vector-effect="non-scaling-stroke"/>',
    miniPath: (x, y, w, h) => {
      const p = (px, py) => `${(x + w * px).toFixed(1)},${(y + h * py).toFixed(1)}`;
      return `M ${p(0.13, 0.03)} L ${p(0.87, 0.03)} Q ${p(0.98, 0.03)} ${p(0.98, 0.15)} L ${p(0.98, 0.67)} Q ${p(0.98, 0.79)} ${p(0.87, 0.79)} L ${p(0.39, 0.79)} L ${p(0.18, 0.97)} L ${p(0.23, 0.79)} L ${p(0.13, 0.79)} Q ${p(0.02, 0.79)} ${p(0.02, 0.67)} L ${p(0.02, 0.15)} Q ${p(0.02, 0.03)} ${p(0.13, 0.03)} Z`;
    },
  },
  {
    id: 'arrowRight',
    group: 'flow',
    label: '流程右箭头',
    key: '',
    w: 214, h: 118, fill: 3, fs: 15, al: 'center',
    pad: '20% 30% 20% 10%',
    padRatio: 0.4,
    renderKind: 'svg',
    hint: '点击放置流程块状箭头，或拖出大小',
    iconInner: '<path d="M3.5 8.8h10.2V4.5L20.8 12l-7.1 7.5v-4.3H3.5Z"/>',
    poly: [[2, 24], [64, 24], [64, 3], [98, 50], [64, 97], [64, 76], [2, 76]],
    svgInner: '<polygon points="2,24 64,24 64,3 98,50 64,97 64,76 2,76" vector-effect="non-scaling-stroke"/>',
  },
  {
    id: 'cross',
    group: 'flow',
    label: '十字形',
    key: '',
    w: 156, h: 156, fill: 2, fs: 15, al: 'center',
    pad: '28% 12%',
    padRatio: 0.42,
    renderKind: 'svg',
    proportionalResize: true,
    hint: '点击放置十字形，或拖出大小（Shift 画正十字）',
    iconInner: '<path d="M9 3.5h6V9h5.5v6H15v5.5H9V15H3.5V9H9Z"/>',
    poly: [[34, 2], [66, 2], [66, 34], [98, 34], [98, 66], [66, 66], [66, 98], [34, 98], [34, 66], [2, 66], [2, 34], [34, 34]],
    svgInner: '<polygon points="34,2 66,2 66,34 98,34 98,66 66,66 66,98 34,98 34,66 2,66 2,34 34,34" vector-effect="non-scaling-stroke"/>',
  },
];

const BY_ID = new Map(GEO_SHAPES.map((s) => [s.id, s]));

export function geoShapeById(id) {
  return BY_ID.get(id) || null;
}

export function isGeoShape(id) {
  return BY_ID.has(id);
}

export function isSvgGeoShape(id) {
  return BY_ID.get(id)?.renderKind === 'svg';
}

export function geoShapeSvgInner(id) {
  return BY_ID.get(id)?.svgInner || '';
}

export function geoShapesInGroup(groupId) {
  return GEO_SHAPES.filter((s) => s.group === groupId);
}

/**
 * 计算从图形中心 (0,0) 朝 (dx, dy) 方向射出的射线与图形外轮廓交点比例 k，
 * 使箭头连线精准停靠在菱形、三角形、六边形、平行四边形、椭圆等真实边缘外侧。
 */
export function shapeEdgeScale(type, dx, dy, hw, hh) {
  if (!dx && !dy) return 0;
  const def = BY_ID.get(type);
  if (type === 'ellipse' || def?.rayEllipse) {
    return 1 / Math.sqrt((dx * dx) / (hw * hw) + (dy * dy) / (hh * hh));
  }
  if (type === 'diamond') {
    return 1 / (Math.abs(dx) / hw + Math.abs(dy) / hh);
  }
  if (def?.poly?.length >= 3) {
    // 将多边形顶点从 [0..100, 0..100] 映射到 [-hw..hw, -hh..hh] 并求射线 (t*dx, t*dy) 的最外侧正交点
    const pts = def.poly.map(([px, py]) => [((px - 50) / 48.5) * hw, ((py - 50) / 48.5) * hh]);
    let bestT = 0;
    for (let i = 0; i < pts.length; i++) {
      const [x1, y1] = pts[i];
      const [x2, y2] = pts[(i + 1) % pts.length];
      const sx = x2 - x1;
      const sy = y2 - y1;
      const denom = dx * sy - dy * sx;
      if (Math.abs(denom) < 1e-9) continue;
      const t = (x1 * sy - y1 * sx) / denom;
      const u = (x1 * dy - y1 * dx) / denom;
      if (t > 1e-6 && u >= -1e-6 && u <= 1 + 1e-6 && t > bestT) {
        bestT = t;
      }
    }
    if (bestT > 0) return bestT;
  }
  return Math.min(hw / Math.abs(dx || 1e-9), hh / Math.abs(dy || 1e-9));
}

/**
 * 为画布列表缩略图与模板预览生成对应几何图形的 SVG 元素字符串
 */
export function renderMiniGeoShapeSVG(s, { fill = 'none', stroke = 'none', sw = 0.9, dash = '', extraClass = '' } = {}) {
  const def = BY_ID.get(s?.t);
  const cls = extraClass ? ` class="${extraClass}"` : '';
  const strokeAttr = stroke && stroke !== 'none' && sw > 0 ? ` stroke="${stroke}" stroke-width="${sw}"${dash}` : '';
  const x = Number(s?.x) || 0;
  const y = Number(s?.y) || 0;
  const w = Number(s?.w) || 0;
  const h = Number(s?.h) || 0;
  if (s?.t === 'ellipse') {
    return `<ellipse cx="${(x + w / 2).toFixed(1)}" cy="${(y + h / 2).toFixed(1)}" rx="${(w / 2).toFixed(1)}" ry="${(h / 2).toFixed(1)}" fill="${fill}"${strokeAttr}${cls}/>`;
  }
  if (def?.poly) {
    const pts = def.poly.map(([px, py]) => `${(x + (w * px) / 100).toFixed(1)},${(y + (h * py) / 100).toFixed(1)}`).join(' ');
    return `<polygon points="${pts}" fill="${fill}"${strokeAttr}${cls}/>`;
  }
  if (def?.miniPath) {
    return `<path d="${def.miniPath(x, y, w, h)}" fill="${fill}"${strokeAttr}${cls}/>`;
  }
  const rx = s?.frame ? 16 : s?.t === 'round' ? Math.min(14, Math.min(w, h) * 0.22) : (s?.t === 'sticky' ? 2.5 : 2);
  return `<rect x="${x.toFixed(1)}" y="${y.toFixed(1)}" width="${w.toFixed(1)}" height="${h.toFixed(1)}" rx="${Number(rx).toFixed(1)}" fill="${fill}"${strokeAttr}${cls}/>`;
}
