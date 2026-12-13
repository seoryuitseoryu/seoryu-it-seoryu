// Vercel Serverless Function: /api/send-email
// 서류it서류 - Resend API 기반 실제 첨부파일 이메일 발송 (Zero-dependency, Node 20+ native fetch)

const emailRateStore = new Map();

function getClientIp(req) {
  const xff = req.headers['x-forwarded-for'];
  if (typeof xff === 'string' && xff.length > 0) {
    return xff.split(',')[0].trim();
  }
  return req.headers['x-real-ip'] || req.socket?.remoteAddress || 'unknown';
}

function checkRateLimit(ip, limit) {
  const today = new Date().toISOString().slice(0, 10);
  const key = `mail:${ip}:${today}`;
  const current = emailRateStore.get(key) || 0;
  if (current >= limit) {
    return { allowed: false, remaining: 0, limit };
  }
  emailRateStore.set(key, current + 1);
  if (emailRateStore.size > 5000) {
    for (const k of emailRateStore.keys()) {
      if (!k.endsWith(today)) emailRateStore.delete(k);
    }
  }
  return { allowed: true, remaining: Math.max(0, limit - (current + 1)), limit };
}

function isValidEmail(email) {
  return typeof email === 'string' && /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email.trim());
}

function escapeHtml(str) {
  return String(str || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

export default async function handler(req, res) {
  if (req.method === 'OPTIONS') {
    res.setHeader('Allow', 'POST, OPTIONS');
    return res.status(200).end();
  }
  if (req.method !== 'POST') {
    return res.status(405).json({ error: 'Method not allowed' });
  }

  const resendKey = process.env.RESEND_API_KEY;
  if (!resendKey) {
    return res.status(503).json({
      error: '이메일 서버 설정이 아직 완료되지 않았습니다. Vercel 환경변수에 RESEND_API_KEY를 등록해 주세요.',
      code: 'MISSING_RESEND_KEY'
    });
  }

  const dailyLimit = Number(process.env.DAILY_EMAIL_LIMIT || 5);
  const ip = getClientIp(req);
  const quota = checkRateLimit(ip, dailyLimit);
  if (!quota.allowed) {
    return res.status(429).json({
      error: `오늘의 무료 이메일 발송 한도(${dailyLimit}회)를 모두 사용하셨습니다. 파일 저장 후 메일 앱으로 전송해 주세요.`,
      remaining: 0,
      limit: dailyLimit
    });
  }

  try {
    const body = typeof req.body === 'string' ? JSON.parse(req.body) : (req.body || {});
    const { toEmail, fromEmail, sendCopyToSelf, subject, message, filename, attachmentBase64 } = body;

    if (!isValidEmail(toEmail)) {
      return res.status(400).json({ error: '받는 사람 이메일 주소 형식이 올바르지 않습니다.' });
    }
    if (fromEmail && !isValidEmail(fromEmail)) {
      return res.status(400).json({ error: '내 이메일(회신 주소) 형식이 올바르지 않습니다.' });
    }
    if (!attachmentBase64 || typeof attachmentBase64 !== 'string') {
      return res.status(400).json({ error: '첨부할 서류 파일 데이터가 누락되었습니다.' });
    }

    const recipients = [toEmail.trim()];
    if (sendCopyToSelf && fromEmail && fromEmail.trim().toLowerCase() !== toEmail.trim().toLowerCase()) {
      recipients.push(fromEmail.trim());
    }

    const safeSubject = (subject || '[서류it서류] 작성 완료된 서류를 보내드립니다.').slice(0, 150);
    const safeFilename = (filename || '서류it서류_작성완료.pdf').replace(/[\\/:*?"<>|]/g, '_');
    const safeMsgHtml = escapeHtml(message || '작성 완료된 서류를 첨부하여 보내드립니다. 확인 부탁드립니다.').replace(/\n/g, '<br>');
    const senderInfo = fromEmail
      ? `<p style="margin:0 0 12px;color:#475569;font-size:13px;">보낸 사람(회신 주소): <strong>${escapeHtml(fromEmail.trim())}</strong></p>`
      : '';

    const html = `
      <div style="font-family:-apple-system,BlinkMacSystemFont,'Apple SD Gothic Neo','Malgun Gothic',sans-serif;max-width:560px;margin:0 auto;padding:24px;background:#f8fafc;border-radius:16px;">
        <div style="background:#ffffff;border:1px solid #e2e8f0;border-radius:14px;padding:24px;">
          <div style="display:inline-block;background:linear-gradient(135deg,#2563eb,#0ea5e9);color:#fff;font-weight:800;font-size:13px;padding:6px 12px;border-radius:999px;margin-bottom:16px;">서류it서류</div>
          <h2 style="margin:0 0 14px;font-size:18px;color:#0f172a;">${escapeHtml(safeSubject)}</h2>
          ${senderInfo}
          <div style="background:#f8fafc;border-radius:10px;padding:16px;font-size:14px;line-height:1.65;color:#1e293b;margin-bottom:18px;">
            ${safeMsgHtml}
          </div>
          <p style="margin:0;font-size:12px;color:#64748b;">
            📎 첨부파일: <strong>${escapeHtml(safeFilename)}</strong>
          </p>
        </div>
        <p style="text-align:center;font-size:11px;color:#94a3b8;margin-top:14px;">
          본 메일은 모바일 서류 간편 작성 서비스 <strong>서류it서류</strong>를 통해 발송되었습니다.${fromEmail ? ' 답장 시 보낸 사람 주소로 회신됩니다.' : ''}
        </p>
      </div>
    `;

    const resendFrom = process.env.RESEND_FROM || '서류it서류 <onboarding@resend.dev>';
    const payload = {
      from: resendFrom,
      to: recipients,
      subject: safeSubject,
      html,
      attachments: [{ filename: safeFilename, content: attachmentBase64 }]
    };
    if (fromEmail && isValidEmail(fromEmail)) {
      payload.reply_to = fromEmail.trim();
    }

    const resp = await fetch('https://api.resend.com/emails', {
      method: 'POST',
      headers: {
        'Authorization': `Bearer ${resendKey}`,
        'Content-Type': 'application/json',
        'User-Agent': 'seoryu-it-seoryu/1.0'
      },
      body: JSON.stringify(payload)
    });

    const data = await resp.json().catch(() => ({}));
    if (!resp.ok) {
      let friendlyMsg = data?.message || '이메일 발송에 실패했습니다.';
      if (resp.status === 403 && /testing emails|verify a domain/i.test(friendlyMsg)) {
        friendlyMsg =
          '현재 Resend 테스트 모드라 가입한 본인 이메일로만 발송할 수 있습니다. ' +
          '다른 사람에게 보내려면 Resend에서 본인 도메인을 인증하고 Vercel 환경변수 RESEND_FROM을 변경해 주세요.';
      }
      return res.status(resp.status).json({
        error: friendlyMsg,
        code: resp.status === 403 ? 'RESEND_DOMAIN_UNVERIFIED' : 'RESEND_ERROR',
        remaining: quota.remaining,
        limit: quota.limit
      });
    }

    return res.status(200).json({
      ok: true,
      id: data.id,
      sentTo: recipients,
      remaining: quota.remaining,
      limit: quota.limit
    });
  } catch (err) {
    console.error('[api/send-email] error:', err);
    return res.status(500).json({ error: '이메일 발송 중 서버 오류가 발생했습니다.' });
  }
}
