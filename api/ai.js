// Vercel Serverless Function: /api/ai
// 서류it서류 - Gemini AI 보안 중계 API (Zero-dependency, Node 20+ native fetch)

const rateStore = new Map();

function getClientIp(req) {
  const xff = req.headers['x-forwarded-for'];
  if (typeof xff === 'string' && xff.length > 0) {
    return xff.split(',')[0].trim();
  }
  return req.headers['x-real-ip'] || req.socket?.remoteAddress || 'unknown';
}

function checkRateLimit(ip, limit) {
  const today = new Date().toISOString().slice(0, 10);
  const key = `${ip}:${today}`;
  const current = rateStore.get(key) || 0;
  if (current >= limit) {
    return { allowed: false, remaining: 0, limit };
  }
  rateStore.set(key, current + 1);
  if (rateStore.size > 5000) {
    for (const k of rateStore.keys()) {
      if (!k.endsWith(today)) rateStore.delete(k);
    }
  }
  return { allowed: true, remaining: Math.max(0, limit - (current + 1)), limit };
}

async function callGemini({ apiKey, model, systemInstruction, parts, expectJson }) {
  const url = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent`;
  const payload = {
    contents: [{ role: 'user', parts }],
    generationConfig: {
      temperature: expectJson ? 0.3 : 0.6,
      maxOutputTokens: 2048
    }
  };
  if (systemInstruction) {
    payload.systemInstruction = { parts: [{ text: systemInstruction }] };
  }
  if (expectJson) {
    payload.generationConfig.responseMimeType = 'application/json';
  }

  const resp = await fetch(url, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'x-goog-api-key': apiKey
    },
    body: JSON.stringify(payload)
  });

  const data = await resp.json().catch(() => ({}));
  return { ok: resp.ok, status: resp.status, data };
}

export default async function handler(req, res) {
  if (req.method === 'OPTIONS') {
    res.setHeader('Allow', 'POST, OPTIONS');
    return res.status(200).end();
  }
  if (req.method !== 'POST') {
    return res.status(405).json({ error: 'Method not allowed' });
  }

  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) {
    return res.status(503).json({
      error: 'AI 서버 설정이 아직 완료되지 않았습니다. Vercel 환경변수에 GEMINI_API_KEY를 등록해 주세요.',
      code: 'MISSING_API_KEY'
    });
  }

  const dailyLimit = Number(process.env.DAILY_AI_LIMIT || 15);
  const ip = getClientIp(req);
  const quota = checkRateLimit(ip, dailyLimit);
  if (!quota.allowed) {
    return res.status(429).json({
      error: `오늘의 무료 AI 사용 한도(${dailyLimit}회)를 모두 사용하셨습니다. 내일 다시 이용해 주세요!`,
      remaining: 0,
      limit: dailyLimit
    });
  }

  try {
    const body = typeof req.body === 'string' ? JSON.parse(req.body) : (req.body || {});
    const { mode, prompt, history, imageBase64, imageMime, currentForm } = body;

    let systemInstruction = '';
    const parts = [];
    let expectJson = false;

    if (mode === 'chat') {
      systemInstruction =
        '당신은 대한민국 공공기관·지원사업·민원·계약 서류 작성 전문 AI 도우미 "서류it서류 AI"입니다. ' +
        '첨부된 서류 이미지가 있다면 서류의 제목, 취지, 필수 항목을 먼저 파악한 뒤 답변하세요. ' +
        '사용자가 작성 요령이나 예시 문구를 물어보면 군더더기 없이 바로 복사해서 칸에 넣을 수 있는 자연스러운 공문서·비즈니스 한국어 문구를 제안해 주세요. ' +
        '답변은 모바일 화면에서 읽기 좋게 간결하게 정리해 주세요.';
      if (imageBase64) {
        parts.push({ inlineData: { mimeType: imageMime || 'image/jpeg', data: imageBase64 } });
      }
      const histText = Array.isArray(history) && history.length
        ? history.slice(-6).map(h => `${h.role === 'user' ? '사용자' : 'AI'}: ${h.text}`).join('\n') + '\n\n'
        : '';
      parts.push({ text: `${histText}사용자 질문: ${prompt || '이 서류를 작성하는 핵심 요령을 알려줘.'}` });
    } else if (mode === 'draft') {
      systemInstruction =
        '당신은 한국 공공기관·지원사업·각종 신청서 문구 작성 전문가입니다. ' +
        '첨부된 서류 이미지의 맥락과 사용자가 입력한 키워드를 바탕으로, 빈칸에 바로 넣을 수 있는 완성된 한국어 문구만 출력하세요. ' +
        '인사말, 설명, 따옴표, 마크다운 기호 없이 순수하게 칸에 들어갈 본문 텍스트만 2~4문장으로 작성하세요.';
      if (imageBase64) {
        parts.push({ inlineData: { mimeType: imageMime || 'image/jpeg', data: imageBase64 } });
      }
      parts.push({ text: `작성할 항목/키워드: ${prompt || '신청 사유를 정중하고 설득력 있게 작성해줘'}` });
    } else if (mode === 'form_builder') {
      expectJson = true;
      systemInstruction =
        '당신은 대한민국 표준 공문서·신청서·계약서 양식 설계 전문가입니다. ' +
        '사용자의 요청(및 기존 양식 JSON이 있으면 그 수정 요청)을 바탕으로 깔끔한 A4 한국 서류 양식을 아래 JSON 스키마로만 반환하세요.\n' +
        '{\n' +
        '  "title": "서류 제목 (예: 시설 대관 신청서)",\n' +
        '  "subtitle": "상단 안내 문구 또는 기관명",\n' +
        '  "sections": [\n' +
        '    {\n' +
        '      "heading": "1. 신청인 정보",\n' +
        '      "rows": [\n' +
        '        [\n' +
        '          { "label": "성명", "value": "", "suffix": "", "width": 1 },\n' +
        '          { "label": "연락처", "value": "", "suffix": "", "width": 1 }\n' +
        '        ],\n' +
        '        [\n' +
        '          { "label": "사용인원", "value": "", "suffix": "명", "width": 1 },\n' +
        '          { "label": "이용일자", "value": "202   년    월    일", "suffix": "", "width": 1 }\n' +
        '        ],\n' +
        '        [\n' +
        '          { "label": "신청사유", "value": "", "suffix": "", "width": 2, "multiline": true, "height": 150 }\n' +
        '        ]\n' +
        '      ]\n' +
        '    }\n' +
        '  ],\n' +
        '  "declaration": "위와 같이 신청합니다.",\n' +
        '  "dateLine": "202   년      월      일",\n' +
        '  "signerLabel": "신청인 :                          (서명 또는 인)",\n' +
        '  "recipient": "○○기관장 귀하",\n' +
        '  "assistantMessage": "사용자에게 전달할 짧은 제작/수정 완료 안내 (1~2문장)"\n' +
        '}\n' +
        '규칙: 입력 칸의 value는 기본적으로 빈 문자열("")로 두고, 날짜나 체크항목 등 미리 인쇄될 텍스트만 value에 넣으세요. 단위(명, 원, 개, 시간 등)는 suffix에 넣으세요.';
      const currentText = currentForm ? `현재 양식 JSON:\n${JSON.stringify(currentForm)}\n\n` : '';
      parts.push({ text: `${currentText}사용자 요청: ${prompt}` });
    } else {
      return res.status(400).json({ error: '지원하지 않는 AI 모드입니다.' });
    }

    const preferredModel = process.env.GEMINI_MODEL || 'gemini-3.5-flash-lite';
    const fallbackModels = [preferredModel, 'gemini-3.5-flash-lite', 'gemini-3.6-flash', 'gemini-2.5-flash-lite']
      .filter((v, i, a) => v && a.indexOf(v) === i);

    let lastError = null;
    for (const model of fallbackModels) {
      const result = await callGemini({ apiKey, model, systemInstruction, parts, expectJson });
      if (result.ok) {
        const text = result.data?.candidates?.[0]?.content?.parts?.map(p => p.text || '').join('').trim() || '';
        if (!text) {
          lastError = 'AI 응답이 비어 있습니다.';
          continue;
        }
        if (expectJson) {
          try {
            const clean = text.replace(/^```json\s*/i, '').replace(/```\s*$/i, '').trim();
            const formJson = JSON.parse(clean);
            return res.status(200).json({
              ok: true,
              form: formJson,
              text: formJson.assistantMessage || '요청하신 서류 양식을 완성했습니다!',
              remaining: quota.remaining,
              limit: quota.limit
            });
          } catch (e) {
            lastError = '양식 JSON 파싱 중 오류가 발생했습니다.';
            continue;
          }
        }
        return res.status(200).json({ ok: true, text, remaining: quota.remaining, limit: quota.limit });
      }
      lastError = result.data?.error?.message || `HTTP ${result.status}`;
      if (result.status === 401 || result.status === 403) break;
    }

    return res.status(502).json({
      error: `AI 호출에 실패했습니다: ${lastError || '일시적 오류'}`,
      remaining: quota.remaining,
      limit: quota.limit
    });
  } catch (err) {
    console.error('[api/ai] error:', err);
    return res.status(500).json({ error: '서버 처리 중 오류가 발생했습니다. 잠시 후 다시 시도해 주세요.' });
  }
}
