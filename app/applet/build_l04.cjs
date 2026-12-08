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
    [35.5333, 6.0918], [35.5342, 6.0932], [35.5275, 6.0954], [35.5366, 6.1291],
    [35.5329, 6.0930], [35.5380, 6.1300], [35.5420, 6.1400], [35.5530, 6.1581],
    [35.5452, 6.1678], [35.5470, 6.1718], [35.5504, 6.1748], [35.5561, 6.1741],
    [35.5497, 6.1821], [35.5458, 6.1888], [35.5402, 6.1902], [35.5356, 6.1956]
  ];
  const outRes = await get(`https://router.project-osrm.org/route/v1/driving/${outAnchors.map(p=>p[1]+','+p[0]).join(';')}?overview=full&geometries=geojson&steps=true`);
  const { poly: outPoly, legRanges: outLegs } = getLegRanges(outRes.routes[0]);

  const retAnchors = [
    [35.5356, 6.1956], [35.5397, 6.1905], [35.5448, 6.1871], [35.5476, 6.1846],
    [35.5535, 6.1708], [35.5481, 6.1735], [35.5561, 6.1741], [35.5524, 6.1788],
    [35.5452, 6.1678], [35.5530, 6.1581], [35.5520, 6.1500], [35.5510, 6.1400],
    [35.5380, 6.1300], [35.5350, 6.1200], [35.5367, 6.1291], [35.5337, 6.1176],
    [35.5318, 6.1085], [35.5333, 6.0918]
  ];
  const retRes = await get(`https://router.project-osrm.org/route/v1/driving/${retAnchors.map(p=>p[1]+','+p[0]).join(';')}?overview=full&geometries=geojson&steps=true`);
  const { poly: retPoly, legRanges: retLegs } = getLegRanges(retRes.routes[0]);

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

  const outNames = [
    ["حي 900 مسكن حملة 03 (نقطة الانطلاق)", "Cité 900 Logements Hamla 03 (Départ Aller)", 42, 35],
    ["الطريق المؤدي إلى ممرات 1-2 بحي حملة 03", "Allées 1-2, Hamla 03", 45, 32],
    ["نقطة الدوران المحول الشمالي", "Rond-point Échangeur Nord", 48, 38],
    ["محور شارع المروري إلى نقطة الدوران 1020 مسكن ثم قبل CASNOS", "Rond-point 1020 Logements puis avant CASNOS", 50, 41],
    ["تجزئة بين فليس", "Lotissement Benflis", 46, 36],
    ["امتداد عمارات الأخوة خزار", "Extension Bâtiments Frères Khazar", 44, 33],
    ["عمارات حي 150 مسكن وتجزئة حي طاشي", "Cité 150 Logements & Lotissement Tachi", 49, 39],
    ["شارع قعودة مصطفى", "Rue Kaouda Mustapha", 52, 43],
    ["شارع الجيش الوطني الشعبي (طريق بسكرة)", "Avenue de l'ANP / Route de Biskra", 65, 54],
    ["شارع 19 جوان إلى غاية عمارات الموظفين (عمارات الروس سابقاً)", "Rue du 19 Juin / Cité des Fonctionnaires", 58, 47],
    ["من جهة مسجد بلال بن رباح ثم شارع عبد المجيد عبد الصمد", "Mosquée Bilal Ibn Rabah puis Rue Abdelmadjid Abdessamad", 60, 49],
    ["محور الدوران القريب من مقر السينما", "Rond-point près du Cinéma", 70, 62],
    ["شارع بوخلوف محمد الهادي ثم شارع بوخلخال محمد بن الحسن", "Rue Boukhlouf & Rue Boukhelkhal", 62, 51],
    ["محور الدوران المؤدي إلى شارع عبد المجيد عبد الصمد نحو حي 350 مسكن عدل", "Rond-point vers Cité 350 Logements AADL", 55, 44],
    ["مقر مؤسسة EPLF بارك أفوراج نحو ممرات 2000 مسكن و286 مسكن", "Siège EPLF Parc à Fourrage → Cité 286 Logements", 48, 37],
    ["الملعب الجواري القريب من الحي السكني 286 مسكن (نقطة الوصول)", "Cité 286 Logements / Stade de proximité (Terminus Aller)", 40, 30],
  ];

  const retNames = [
    ["الرصيف المجاور للملعب الجواري القريب من الحي السكني 286 مسكن (نقطة الانطلاق)", "Cité 286 Logements, EPLF (Départ Retour)", 44, 33],
    ["الممرات المؤدية إلى ملتقى الطرق القريب من ثانوية غدة أحمد", "Allées près Lycée Moudjahid Ghedda Ahmed", 46, 35],
    ["حي 2000 مسكن عدل بارك أفوراج نحو ملتقى الطرق دار السينما", "Cité 2000 Logements AADL vers Cinéma Parc à Fourrage", 49, 38],
    ["شارع بوخلوف محمد بن الحسن والممرات المجاورة لحي 350 مسكن عدل", "Rue Boukhelkhal & Cité 350 Logements AADL", 52, 41],
    ["نقطة الدوران دار السينما ثم ساحة الحرية بوسط المدينة", "Rond-point Cinéma puis Place de la Liberté", 68, 59],
    ["ممرات صالح نزار ثم شارع عبد المجيد عبد الصمد", "Allées Salah Nezzar puis Rue Abdelmadjid Abdessamad", 61, 50],
    ["نقطة الدوران الجندي المجهول", "Rond-point Soldat Inconnu", 73, 65],
    ["شارع الإخوة بوزيدي", "Rue Frères Bouzidi", 57, 46],
    ["شارع الجيش الوطني الشعبي (طريق بسكرة)", "Avenue de l'ANP / Route de Biskra", 64, 53],
    ["شارع قعودة مصطفى", "Rue Kaouda Mustapha", 51, 42],
    ["امتداد عمارات صليحي", "Extension Bâtiments Salhi", 47, 37],
    ["شارع (C) تجزئة بن فليس", "Rue C, Lotissement Benflis", 45, 34],
    ["حي 800 مسكن", "Cité 800 Logements", 43, 32],
    ["حي 300 مسكن", "Cité 300 Logements", 41, 30],
    ["نقطة الدوران حي 1020 مسكن", "Rond-point Cité 1020 Logements", 44, 33],
    ["قسم الطريق المروري إلى شارع الإخوة مواش", "Rue Frères Mouach", 46, 35],
    ["شارع الإخوة مزغاش", "Rue Frères Mezghache", 48, 38],
    ["ممرات مقر بلدية حملة في اتجاه المجمع 1-2 ثم حي 900 مسكن (نقطة الوصول)", "Siège APC Hamla vers Cité 900 Logements (Terminus Retour)", 42, 34],
  ];

  const pad = n => String(n).padStart(2, "0");
  let stationsTs = "  // === الخط 04 (053004) - EPLF: مسار الذهاب (حي 900 مسكن حملة 03 ← حي 286 مسكن بارك أفوراج) ===\n";
  outStops.forEach((s, i) => {
    const [nameAr, nameFr, cong, wait] = outNames[i];
    const id = `l04-out-${pad(i + 1)}`;
    stationsTs += `  {
    id: "${id}",
    nameAr: ${JSON.stringify(nameAr)},
    nameFr: ${JSON.stringify(nameFr)},
    coords: [${s.offset[0]}, ${s.offset[1]}],
    congestionRate: ${cong},
    waitingPassengers: ${wait},
    isBlackSpot: false,
    iotSensors: { apcOnline: true, cameraOnline: true, loraGatewaySignal: ${93 + (i % 6)}, lastPingSecondsAgo: ${1 + (i % 3)} },
    routes: ["route-04-outbound"],
    lineCode: "053004",
    directionAr: "مسار الذهاب (حملة 03 ← بارك أفوراج)",
    stopOrder: ${i + 1},
  },\n`;
  });

  stationsTs += "  // === الخط 04 (053004) - EPLF: مسار الإياب (حي 286 مسكن بارك أفوراج ← حي 900 مسكن حملة 03) ===\n";
  retStops.forEach((s, i) => {
    const [nameAr, nameFr, cong, wait] = retNames[i];
    const id = `l04-ret-${pad(i + 1)}`;
    stationsTs += `  {
    id: "${id}",
    nameAr: ${JSON.stringify(nameAr)},
    nameFr: ${JSON.stringify(nameFr)},
    coords: [${s.offset[0]}, ${s.offset[1]}],
    congestionRate: ${cong},
    waitingPassengers: ${wait},
    isBlackSpot: false,
    iotSensors: { apcOnline: true, cameraOnline: true, loraGatewaySignal: ${93 + (i % 6)}, lastPingSecondsAgo: ${1 + (i % 3)} },
    routes: ["route-04-return"],
    lineCode: "053004",
    directionAr: "مسار الإياب (بارك أفوراج ← حملة 03)",
    stopOrder: ${i + 1},
  },\n`;
  });

  const outIds = outNames.map((_, i) => `"l04-out-${pad(i + 1)}"`).join(",\n      ");
  const retIds = retNames.map((_, i) => `"l04-ret-${pad(i + 1)}"`).join(",\n      ");
  const outWps = outWaypoints.map(w => `      [${w[0]}, ${w[1]}],`).join("\n");
  const retWps = retWaypoints.map(w => `      [${w[0]}, ${w[1]}],`).join("\n");

  const routesTs = `  {
    id: "route-04-outbound",
    code: "الخط 04 - ذهاب (053004)",
    nameAr: "حي 900 مسكن حملة 03 ← وسط المدينة ← حي 286 مسكن (EPLF بارك أفوراج)",
    nameFr: "053004 Aller: Hamla 03 (900 Logts) → Centre-Ville → Parc à Fourrage (286 Logts)",
    color: "#D946EF", // Fuchsia / Magenta
    frequencyMinutes: 12,
    activeBusesCount: 5,
    stations: [
      ${outIds}
    ],
    waypoints: [
${outWps}
    ],
  },
  {
    id: "route-04-return",
    code: "الخط 04 - إياب (053004)",
    nameAr: "حي 286 مسكن (EPLF بارك أفوراج) ← وسط المدينة ← حي 900 مسكن حملة 03",
    nameFr: "053004 Retour: Parc à Fourrage (286 Logts) → Centre-Ville → Hamla 03 (900 Logts)",
    color: "#38BDF8", // Sky Blue
    frequencyMinutes: 12,
    activeBusesCount: 5,
    stations: [
      ${retIds}
    ],
    waypoints: [
${retWps}
    ],
  },`;

  let transitCode = fs.readFileSync("src/data/batnaTransitData.ts", "utf8");
  const stAnchor = "    stopOrder: 10,\n  },\n];\n";
  if (transitCode.includes(stAnchor)) {
    transitCode = transitCode.replace(stAnchor, "    stopOrder: 10,\n  },\n" + stationsTs + "];\n");
  }

  const rtAnchor = "export const BATNA_ROUTES: RouteData[] = filterActiveRoutes([\n";
  if (transitCode.includes(rtAnchor)) {
    transitCode = transitCode.replace(rtAnchor, rtAnchor + routesTs + "\n");
  }

  fs.writeFileSync("src/data/batnaTransitData.ts", transitCode);
  console.log("Successfully injected Line 04 into batnaTransitData.ts");
})();
