import express, { Request, Response } from 'express';
import path from 'path';
import { fileURLToPath } from 'url';
import dotenv from 'dotenv';
import { GoogleGenAI } from '@google/genai';

dotenv.config();

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const app = express();
// Dev server must strictly run on port 3000 (port 8080 is used by Nginx reverse proxy)
const PORT = 3000;

app.use(express.json());

function createGeminiClient(): GoogleGenAI | null {
  const apiKey = process.env.GEMINI_API_KEY || '';
  if (!apiKey) return null;
  return new GoogleGenAI({
    apiKey,
    httpOptions: {
      headers: {
        'User-Agent': 'aistudio-build',
      },
    },
  });
}

function extractApiErrorInfo(err: unknown): {
  status: number;
  code: string;
  message: string;
} {
  const rawMessage = err instanceof Error ? err.message : String(err || 'Unknown error');
  const statusMatch =
    (err as { status?: number })?.status ||
    (rawMessage.includes('"code":429') || rawMessage.includes('RESOURCE_EXHAUSTED')
      ? 429
      : rawMessage.includes('"code":403') || rawMessage.includes('PERMISSION_DENIED')
      ? 403
      : rawMessage.includes('"code":404') || rawMessage.includes('NOT_FOUND')
      ? 404
      : rawMessage.includes('"code":400') || rawMessage.includes('API_KEY_INVALID')
      ? 400
      : 500);

  if (statusMatch === 429) {
    return {
      status: 429,
      code: 'RESOURCE_EXHAUSTED',
      message:
        'تم تجاوز حد الطلبات أو الحصة المتاحة لواجهة Gemini API (429 RESOURCE_EXHAUSTED). يُرجى الانتظار قليلاً ثم إعادة المحاولة، أو اختيار مفتاح API مفعّل للفوترة عبر لوحة Settings > Secrets.',
    };
  }

  if (statusMatch === 403 || statusMatch === 400) {
    return {
      status: statusMatch,
      code: statusMatch === 403 ? 'PERMISSION_DENIED' : 'INVALID_REQUEST',
      message:
        'تعذّر التحقق من صلاحية مفتاح Gemini API. يُرجى مراجعة إعدادات المفتاح في لوحة Settings > Secrets.',
    };
  }

  if (statusMatch === 404) {
    return {
      status: 404,
      code: 'NOT_FOUND',
      message: 'النموذج المطلوب غير متاح حالياً في واجهة Gemini API.',
    };
  }

  return {
    status: 502,
    code: 'UPSTREAM_ERROR',
    message: 'تعذّر الاتصال بخدمة التوجيه الذكي حالياً. يُرجى إعادة المحاولة.',
  };
}

function buildFallbackReroutePlan(params: {
  blackSpotName: string;
  linesText: string;
  congestionRate: number;
  waitingPassengers: number;
  estimatedDelay: number;
  availableDepot: string;
  alternativeRouteAr?: string;
  beturCode?: string;
  levelOfService?: string;
  strategy?: string;
}) {
  const {
    blackSpotName,
    linesText,
    congestionRate,
    waitingPassengers,
    estimatedDelay,
    availableDepot,
    alternativeRouteAr,
    beturCode,
    levelOfService,
    strategy,
  } = params;

  const isFrequencyBoost = strategy === 'frequency_boost';
  const bypassText =
    alternativeRouteAr ||
    `سلوك المحور الالتفافي الموازي انطلاقاً من ${availableDepot} لتفادي عقدة الاختناق في ${blackSpotName} والربط السريع مع مسارات الخطوط ${linesText}.`;

  const actionLine = isFrequencyBoost
    ? `1. الإجراء التشغيلي الفوري (تكثيف التردد): إرسال حافلة الإسناد R-09 (سعة 80 راكباً) فوراً من ${availableDepot} وتقليص زمن التقاطر إلى 5 دقائق لامتصاص الكثافة في ${blackSpotName}.`
    : `1. الإجراء التشغيلي الفوري (مسار تفافي سريع): نشر حافلة الإسناد R-09 من ${availableDepot} وتوجيهها مباشرة عبر الممر السريع نحو ${blackSpotName} لخدمة الخطوط ${linesText}.`;

  const routeLine = `2. المسار الالتفافي الموصى به: ${bypassText}`;
  const impactLine = `3. التخفيض المتوقع للاكتظاظ ووقت الانتظار: خفض معدل الاكتظاظ من ${congestionRate}% إلى ~30% وتقليص التأخير (+${estimatedDelay} د) مع تفريغ ~${Math.max(24, waitingPassengers - 24)} مسافراً منتظراً.`;
  const priorityLine = `4. تنظيم التوقف والأولوية عند التقاطعات${
    beturCode || levelOfService ? ` (${[beturCode, levelOfService].filter(Boolean).join(' / ')})` : ''
  }: منح أولوية العبور لحافلة الدعم ومنع الركن المزدوج بمحيط نقطة التوقف لضمان انسيابية الصعود والنزول.`;

  const aiAnalysisText = `${actionLine}\n\n${routeLine}\n\n${impactLine}\n\n${priorityLine}`;

  return {
    success: true,
    isFallback: true,
    aiAnalysisText,
    groundingSources: [] as { title: string; uri: string }[],
    recommendation: {
      actionTitle: `توجيه حافلة الإسناد R-09 وتفعيل المسار البديل نحو ${blackSpotName}`,
      suggestedRoute: bypassText,
      reliefBusId: 'BUS-RELIEF-09',
      estimatedReliefTimeMinutes: 6,
      expectedCongestionDrop: `من ${congestionRate}% إلى 30%`,
      expectedWaitingReduction: `تفريغ ~${Math.max(24, waitingPassengers - 24)} راكباً خلال دقائق`,
    },
  };
}

async function withTimeout<T>(promise: Promise<T>, timeoutMs = 4500): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    return await Promise.race([
      promise,
      new Promise<T>((_, reject) => {
        timer = setTimeout(() => reject(new Error('GEMINI_TIMEOUT')), timeoutMs);
      }),
    ]);
  } finally {
    if (timer) clearTimeout(timer);
  }
}

// Health check endpoint
app.get('/api/health', (req: Request, res: Response) => {
  res.json({
    status: 'ok',
    app: 'Masarateck Batna Transit',
    geminiConfigured: !!process.env.GEMINI_API_KEY,
    city: 'Batna, Algeria',
  });
});

// API endpoint for AI Smart Transit Rerouting & Relief Dispatch with Google Maps Grounding
app.post('/api/transit/reroute', async (req: Request, res: Response) => {
  const {
    blackSpotName = 'شارع عبد المجيد عبد الصمد / محور ممرات صالح نزار ودار السينما',
    coords,
    busLines = ['03', '04', '08', '09'],
    congestionRate = 94,
    waitingPassengers = 111,
    estimatedDelay = 19,
    activeBusesNearby = 2,
    availableDepot = 'مرآب كشيدة المركزي',
    alternativeRouteAr,
    beturCode,
    levelOfService,
    strategy,
  } = req.body || {};

  const linesText =
    Array.isArray(busLines) && busLines.length > 0
      ? busLines.join('، ')
      : '03، 04، 08، 09';

  const fallbackPayload = buildFallbackReroutePlan({
    blackSpotName,
    linesText,
    congestionRate,
    waitingPassengers,
    estimatedDelay,
    availableDepot,
    alternativeRouteAr,
    beturCode,
    levelOfService,
    strategy,
  });

  const ai = createGeminiClient();
  if (!ai) {
    return res.json(fallbackPayload);
  }

  const lat =
    Array.isArray(coords) && typeof coords[0] === 'number' ? coords[0] : 35.5559;
  const lng =
    Array.isArray(coords) && typeof coords[1] === 'number' ? coords[1] : 6.1741;

  const strategyLabel =
    strategy === 'frequency_boost'
      ? 'تكثيف التردد وتقليص زمن التقاطر إلى 5 دقائق (Double Fleet / Frequency Boost)'
      : 'مسار تفافي سريع لتجاوز عقدة الاختناق (Express Bypass)';

  const prompt = `أنت خبير ذكي في إدارة النقل الحضري وهندسة المرور لمنصة "مساراتك" في مدينة باتنة (الجزائر).
تم رصد نقطة سوداء حرجة في نظام تتبع الحافلات (معايير BETUR):
- الموقع الدقيق: ${blackSpotName} في مدينة باتنة (الإحداثيات: ${lat.toFixed(5)}, ${lng.toFixed(5)}).
- الخطوط الحضرية المتأثرة: الخطوط ${linesText}.
- نسبة الاكتظاظ: ${congestionRate}%.
- عدد المسافرين المنتظرين: ~${waitingPassengers} شخص.
- التأخير المقدر: +${estimatedDelay} دقيقة.
- الحافلات القريبة النشطة: ${activeBusesNearby}.
- مستودع الإسناد الأقرب: ${availableDepot}.
- استراتيجية التدخل المختارة: ${strategyLabel}.

قدّم خطة تدخل تشغيلية سريعة ومختصرة لإعادة توجيه المسارات ونشر حافلة الدعم R-09 متوافقة مع شبكة طرق مدينة باتنة (المحول الشمالي، كشيدة، شارع عبد المجيد عبد الصمد، ممرات صالح نزار، شارع قعودة مصطفى، محور أوتيل براهيمي، القطب السكني حملة 03، وحي تامشيط).

يرجى تقديم التوصية في 4 نقاط مركزة:
1. الإجراء التشغيلي الفوري وحافلة الدعم المقترحة
2. المسار الالتفافي الموصى به
3. التخفيض المتوقع للاكتظاظ ووقت الانتظار
4. إرشادات تنظيم التوقف وإدارة الأولوية عند التقاطعات`;

  try {
    const response = await withTimeout(
      ai.models.generateContent({
        model: 'gemini-4-hydrogen',
        contents: prompt,
        config: {
          tools: [{ googleMaps: {} }],
          toolConfig: {
            retrievalConfig: {
              latLng: {
                latitude: lat,
                longitude: lng,
              },
            },
          },
        },
      }),
      4500
    );

    // Extract Google Maps grounding URLs & snippets as required
    const groundingChunks =
      response.candidates?.[0]?.groundingMetadata?.groundingChunks || [];

    const groundingSources: { title: string; uri: string }[] = [];
    const seenUris = new Set<string>();
    for (const chunk of groundingChunks as Array<{
      maps?: {
        uri?: string;
        title?: string;
        placeAnswerSources?: {
          reviewSnippets?: Array<{ googleMapsUri?: string; title?: string }>;
        };
      };
    }>) {
      if (chunk.maps?.uri && !seenUris.has(chunk.maps.uri)) {
        seenUris.add(chunk.maps.uri);
        groundingSources.push({
          title: chunk.maps.title || 'موقع على خرائط جوجل (باتنة)',
          uri: chunk.maps.uri,
        });
      }
      const snippets = chunk.maps?.placeAnswerSources?.reviewSnippets || [];
      for (const snip of snippets) {
        if (snip.googleMapsUri && !seenUris.has(snip.googleMapsUri)) {
          seenUris.add(snip.googleMapsUri);
          groundingSources.push({
            title: snip.title || chunk.maps?.title || 'تفاصيل الموقع (باتنة)',
            uri: snip.googleMapsUri,
          });
        }
      }
    }

    return res.json({
      success: true,
      isFallback: false,
      aiAnalysisText: response.text || fallbackPayload.aiAnalysisText,
      groundingSources,
      recommendation: fallbackPayload.recommendation,
    });
  } catch (error) {
    const info = extractApiErrorInfo(error);
    console.warn(`[Masaratok] Using ready fallback reroute plan (${info.status} ${info.code})`);
    return res.json(fallbackPayload);
  }
});

// Start server
async function startServer() {
  if (process.env.NODE_ENV !== 'production') {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    app.use(express.static(path.join(__dirname, 'dist')));
    app.get('*', (req: Request, res: Response) => {
      res.sendFile(path.join(__dirname, 'dist', 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`[Masaratok] Server running on http://0.0.0.0:${PORT}`);
  });
}

startServer();
