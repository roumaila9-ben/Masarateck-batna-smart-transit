const https = require('https');
const fs = require('fs');

function get(url) {
  return new Promise((res, rej) => {
    const req = https.get(url, { family: 4, timeout: 10000, headers: { 'User-Agent': 'MasaratakBatna/1.0' } }, (r) => {
      let d = ''; r.on('data', c => d += c);
      r.on('end', () => { try { res(JSON.parse(d)); } catch(e) { rej(e); } });
    });
    req.on('error', rej);
    req.on('timeout', () => req.destroy(new Error('timeout')));
  });
}

function distM(a, b) {
  const R = 6371000;
  const toRad = x => x * Math.PI / 180;
  const dLat = toRad(b[0] - a[0]);
  const dLon = toRad(b[1] - a[1]);
  const s = Math.sin(dLat/2)**2 + Math.cos(toRad(a[0])) * Math.cos(toRad(b[0])) * Math.sin(dLon/2)**2;
  return 2 * R * Math.atan2(Math.sqrt(s), Math.sqrt(1 - s));
}

function snapAndOffset(target, poly, offsetMeters = 7, minIdx = 0, maxIdx = poly.length - 1) {
  let bestDist = Infinity, bestPt = poly[minIdx], bestIdx = minIdx, bestBearing = 0;
  const cosLat = Math.cos(target[0] * Math.PI / 180);
  for (let i = minIdx; i < Math.min(maxIdx, poly.length - 1); i++) {
    const A = poly[i], B = poly[i + 1];
    const ax = A[1] * cosLat, ay = A[0];
    const bx = B[1] * cosLat, by = B[0];
    const px = target[1] * cosLat, py = target[0];
    const vx = bx - ax, vy = by - ay;
    const len2 = vx*vx + vy*vy;
    let t = len2 > 0 ? ((px - ax)*vx + (py - ay)*vy) / len2 : 0;
    t = Math.max(0, Math.min(1, t));
    const projLat = A[0] + t * (B[0] - A[0]);
    const projLon = A[1] + t * (B[1] - A[1]);
    const d = distM(target, [projLat, projLon]);
    if (d < bestDist) {
      bestDist = d;
      bestPt = [projLat, projLon];
      bestIdx = i;
      const dNorth = (B[0] - A[0]) * 111320;
      const dEast = (B[1] - A[1]) * 111320 * cosLat;
      bestBearing = Math.atan2(dEast, dNorth);
    }
  }
  const rightAngle = bestBearing + Math.PI / 2;
  const dNorthOff = Math.cos(rightAngle) * offsetMeters;
  const dEastOff = Math.sin(rightAngle) * offsetMeters;
  const latOff = dNorthOff / 111320;
  const lonOff = dEastOff / (111320 * Math.cos(bestPt[0] * Math.PI / 180));
  return {
    snapped: [Number(bestPt[0].toFixed(6)), Number(bestPt[1].toFixed(6))],
    offset: [Number((bestPt[0] + latOff).toFixed(6)), Number((bestPt[1] + lonOff).toFixed(6))],
    snapDistM: Math.round(bestDist),
    polyIdx: bestIdx
  };
}

function simplifyPoly(pts, minStepM = 50) {
  const out = [pts[0]];
  for (let i = 1; i < pts.length - 1; i++) {
    if (distM(out[out.length - 1], pts[i]) >= minStepM) {
      out.push(pts[i]);
    }
  }
  out.push(pts[pts.length - 1]);
  return out;
}

function getLegRanges(route) {
  const poly = [];
  const legRanges = [];
  route.legs.forEach((leg) => {
    const startIdx = Math.max(0, poly.length - 1);
    leg.steps.forEach((step) => {
      step.geometry.coordinates.forEach((c) => {
        const pt = [Number(c[1].toFixed(6)), Number(c[0].toFixed(6))];
        const prev = poly[poly.length - 1];
        if (!prev || prev[0] !== pt[0] || prev[1] !== pt[1]) {
          poly.push(pt);
        }
      });
    });
    const endIdx = poly.length - 1;
    legRanges.push([startIdx, endIdx]);
  });
  return { poly, legRanges };
}

(async () => {
  const outAnchors = [
    [35.5333, 6.0918], // 1
    [35.5342, 6.0932], // 2
    [35.5275, 6.0954], // 3
    [35.5366, 6.1291], // 4
    [35.5329, 6.0930], // 5
    [35.5380, 6.1300], // 6
    [35.5420, 6.1400], // 7
    [35.5530, 6.1581], // 8
    [35.5452, 6.1678], // 9
    [35.5470, 6.1718], // 10
    [35.5504, 6.1748], // 11
    [35.5561, 6.1741], // 12
    [35.5497, 6.1821], // 13
    [35.5458, 6.1888], // 14
    [35.5402, 6.1902], // 15
    [35.5356, 6.1956], // 16
  ];

  const outRes = await get(`https://router.project-osrm.org/route/v1/driving/${outAnchors.map(p=>p[1]+','+p[0]).join(';')}?overview=full&geometries=geojson&steps=true`);
  const { poly: outPoly, legRanges: outLegs } = getLegRanges(outRes.routes[0]);

  const retAnchors = [
    [35.5356, 6.1956], // 1
    [35.5397, 6.1905], // 2
    [35.5448, 6.1871], // 3
    [35.5476, 6.1846], // 4
    [35.5535, 6.1708], // 5
    [35.5481, 6.1735], // 6
    [35.5561, 6.1741], // 7
    [35.5524, 6.1788], // 8
    [35.5452, 6.1678], // 9
    [35.5530, 6.1581], // 10
    [35.5520, 6.1500], // 11
    [35.5510, 6.1400], // 12
    [35.5380, 6.1300], // 13
    [35.5350, 6.1200], // 14
    [35.5367, 6.1291], // 15
    [35.5337, 6.1176], // 16
    [35.5318, 6.1085], // 17
    [35.5333, 6.0918], // 18
  ];

  const retRes = await get(`https://router.project-osrm.org/route/v1/driving/${retAnchors.map(p=>p[1]+','+p[0]).join(';')}?overview=full&geometries=geojson&steps=true`);
  const { poly: retPoly, legRanges: retLegs } = getLegRanges(retRes.routes[0]);

  console.log('OUT04 dist m:', Math.round(outRes.routes[0].distance), 'RET04 dist m:', Math.round(retRes.routes[0].distance));

  const outSpecs = outAnchors.map((t, idx) => ({ target: t, leg: [Math.max(0, idx-1), Math.min(outLegs.length-1, idx)] }));
  let prevOutIdx = 0;
  const outStops = outSpecs.map((sp, idx) => {
    const lo = Math.max(prevOutIdx, outLegs[sp.leg[0]][0]);
    const hi = outLegs[sp.leg[1]][1];
    const res = snapAndOffset(sp.target, outPoly, 7, lo, hi);
    prevOutIdx = res.polyIdx + 1;
    return { order: idx + 1, ...res };
  });

  const retSpecs = retAnchors.map((t, idx) => ({ target: t, leg: [Math.max(0, idx-1), Math.min(retLegs.length-1, idx)] }));
  let prevRetIdx = 0;
  const retStops = retSpecs.map((sp, idx) => {
    const lo = Math.max(prevRetIdx, retLegs[sp.leg[0]][0]);
    const hi = retLegs[sp.leg[1]][1];
    const res = snapAndOffset(sp.target, retPoly, 7, lo, hi);
    prevRetIdx = res.polyIdx + 1;
    return { order: idx + 1, ...res };
  });

  const outWaypoints = simplifyPoly(outPoly, 50);
  const retWaypoints = simplifyPoly(retPoly, 50);

  fs.writeFileSync('/tmp/line04_final.json', JSON.stringify({ outStops, retStops, outWaypoints, retWaypoints }, null, 2));
  console.log('Line 04 built successfully. outStops:', outStops.length, 'retStops:', retStops.length);
})();
