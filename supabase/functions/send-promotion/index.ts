import { createClient } from 'https://esm.sh/@supabase/supabase-js@2';

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
};

function jsonResponse(payload: unknown, status = 200) {
  return new Response(JSON.stringify(payload), {
    status,
    headers: { ...corsHeaders, 'Content-Type': 'application/json' },
  });
}

function escapeHtml(str: string): string {
  return String(str ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function buildPromotionHtml({
  restaurantName,
  restaurantAddress,
  restaurantPhone,
  recipientName,
  headline,
  bodyText,
  promoCode,
  ctaLabel,
  ctaUrl,
}: {
  restaurantName: string;
  restaurantAddress: string;
  restaurantPhone: string;
  recipientName: string;
  headline: string;
  bodyText: string;
  promoCode?: string | null;
  ctaLabel?: string;
  ctaUrl?: string;
}) {
  const firstName = (recipientName || 'Guest').trim().split(/\s+/)[0] || 'Guest';
  const renderedBody = escapeHtml(bodyText)
    .replace(/\{\{\s*name\s*\}\}/gi, escapeHtml(recipientName || 'Valued Guest'))
    .replace(/\{\{\s*first_name\s*\}\}/gi, escapeHtml(firstName))
    .replace(/\r?\n/g, '<br />');

  const safeUrl =
    ctaUrl && /^https?:\/\//i.test(ctaUrl) ? ctaUrl : 'https://www.schnitzelz.ca';

  return `<!doctype html>
<html>
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width,initial-scale=1" />
</head>
<body style="margin:0;padding:0;background:#120C09;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,sans-serif;color:#F6EFE6;">
  <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="background:#120C09;padding:24px 12px;">
    <tr>
      <td align="center">
        <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="max-width:580px;background:#1C130E;border:1px solid #36261E;border-radius:18px;overflow:hidden;">
          <tr>
            <td style="background:#120C09;border-bottom:2px solid #DB9423;padding:20px 24px;text-align:center;">
              <div style="font-size:24px;font-weight:800;letter-spacing:0.5px;color:#F6EFE6;">${escapeHtml(restaurantName)}</div>
              <div style="font-size:12px;color:#DB9423;margin-top:4px;font-weight:600;letter-spacing:1px;text-transform:uppercase;">Bavarian Kitchen · Direct Special</div>
            </td>
          </tr>
          <tr>
            <td style="padding:28px 26px;">
              <p style="margin:0 0 12px;font-size:14px;color:#C5B5A5;">Hi ${escapeHtml(firstName)},</p>
              <h1 style="margin:0 0 16px;font-size:24px;line-height:1.25;color:#E8A83E;font-weight:800;">${escapeHtml(headline)}</h1>
              <div style="font-size:15px;line-height:1.6;color:#F6EFE6;">${renderedBody}</div>
              ${
                promoCode
                  ? `<div style="margin:22px 0;padding:16px;background:#120C09;border:1px dashed #DB9423;border-radius:12px;text-align:center;">
                      <div style="font-size:11px;text-transform:uppercase;letter-spacing:1.4px;color:#C5B5A5;">Use Promo Code at Checkout</div>
                      <div style="margin-top:6px;font-size:22px;font-weight:800;letter-spacing:2px;color:#E8A83E;font-family:monospace;">${escapeHtml(promoCode)}</div>
                    </div>`
                  : ''
              }
              <div style="margin-top:26px;text-align:center;">
                <a href="${escapeHtml(safeUrl)}" style="display:inline-block;background:#DB9423;color:#120C09;text-decoration:none;font-weight:800;font-size:15px;padding:14px 28px;border-radius:12px;">
                  ${escapeHtml(ctaLabel || 'Order Direct & Save')}
                </a>
              </div>
            </td>
          </tr>
          <tr>
            <td style="background:#120C09;border-top:1px solid #36261E;padding:18px 24px;text-align:center;font-size:12px;color:#C5B5A5;">
              <div style="font-weight:600;color:#F6EFE6;">${escapeHtml(restaurantName)}</div>
              <div style="margin-top:4px;">${escapeHtml(restaurantAddress)}</div>
              <div style="margin-top:2px;">Phone: ${escapeHtml(restaurantPhone)}</div>
              <div style="margin-top:10px;font-size:11px;color:#8E7D6E;">You received this message as a customer of ${escapeHtml(restaurantName)}. Reply to opt out anytime.</div>
            </td>
          </tr>
        </table>
      </td>
    </tr>
  </table>
</body>
</html>`;
}

async function sendViaBrevo(
  apiKey: string,
  senderName: string,
  senderEmail: string,
  replyTo: string,
  toEmail: string,
  toName: string,
  subject: string,
  html: string
) {
  const res = await fetch('https://api.brevo.com/v3/smtp/email', {
    method: 'POST',
    headers: {
      'api-key': apiKey,
      'Content-Type': 'application/json',
      Accept: 'application/json',
    },
    body: JSON.stringify({
      sender: { name: senderName, email: senderEmail },
      replyTo: { email: replyTo || senderEmail, name: senderName },
      to: [{ email: toEmail, name: toName || 'Guest' }],
      subject,
      htmlContent: html,
    }),
  });
  if (!res.ok) {
    const errText = await res.text();
    throw new Error(`Brevo HTTP ${res.status}: ${errText.slice(0, 180)}`);
  }
}

async function sendBatchViaResend(
  apiKey: string,
  fromHeader: string,
  replyTo: string,
  batch: Array<{ email: string; name: string; subject: string; html: string }>
) {
  const payload = batch.map((item) => ({
    from: fromHeader,
    to: [item.email],
    reply_to: replyTo || undefined,
    subject: item.subject,
    html: item.html,
  }));

  const res = await fetch('https://api.resend.com/emails/batch', {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${apiKey}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify(payload),
  });
  if (!res.ok) {
    const errText = await res.text();
    throw new Error(`Resend HTTP ${res.status}: ${errText.slice(0, 180)}`);
  }
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') {
    return new Response('ok', { headers: corsHeaders });
  }

  try {
    const supabaseUrl = Deno.env.get('SUPABASE_URL')!;
    const supabaseAnonKey = Deno.env.get('SUPABASE_ANON_KEY')!;
    const supabaseServiceKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!;

    const authHeader = req.headers.get('Authorization');
    if (!authHeader) {
      return jsonResponse({ error: 'Missing Authorization header' }, 401);
    }

    const userClient = createClient(supabaseUrl, supabaseAnonKey, {
      global: { headers: { Authorization: authHeader } },
    });
    const {
      data: { user },
      error: userErr,
    } = await userClient.auth.getUser();

    if (userErr || !user) {
      return jsonResponse({ error: 'Invalid or expired session' }, 401);
    }

    const admin = createClient(supabaseUrl, supabaseServiceKey);
    const { data: ownerRow } = await admin
      .from('restaurant_owners')
      .select('user_id')
      .eq('user_id', user.id)
      .maybeSingle();

    if (!ownerRow) {
      return jsonResponse({ error: 'Unauthorized: Owner access required' }, 403);
    }

    const body = await req.json();
    const action = body?.action;

    if (action === 'get_integration_status') {
      const { data: integ } = await admin
        .from('owner_integrations')
        .select('*')
        .eq('id', 1)
        .maybeSingle();

      const key = integ?.api_key_or_webhook || '';
      return jsonResponse({
        configured: Boolean(integ && integ.provider !== 'none' && key),
        provider: integ?.provider || 'none',
        sender_name: integ?.sender_name || 'Schnitzelz Abbotsford',
        sender_email: integ?.sender_email || '',
        reply_to: integ?.reply_to || '',
        has_key: Boolean(key),
        key_preview: key ? `••••${key.slice(-4)}` : '',
      });
    }

    if (action === 'save_integration') {
      const provider = String(body.provider || 'none');
      if (!['none', 'brevo', 'resend', 'apps_script'].includes(provider)) {
        return jsonResponse({ error: 'Invalid provider' }, 400);
      }
      const { data: existing } = await admin
        .from('owner_integrations')
        .select('*')
        .eq('id', 1)
        .maybeSingle();

      const nextSecret = String(body.api_key_or_webhook || '').trim()
        ? String(body.api_key_or_webhook).trim()
        : existing?.api_key_or_webhook || '';

      if (provider === 'apps_script' && nextSecret && !/^https:\/\//i.test(nextSecret)) {
        return jsonResponse({ error: 'Apps Script webhook URL must start with https://' }, 400);
      }

      const { error: upsertErr } = await admin.from('owner_integrations').upsert({
        id: 1,
        provider,
        api_key_or_webhook: nextSecret,
        sender_name: String(body.sender_name || 'Schnitzelz Abbotsford').trim(),
        sender_email: String(body.sender_email || '').trim(),
        reply_to: String(body.reply_to || '').trim(),
        updated_at: new Date().toISOString(),
      });

      if (upsertErr) {
        return jsonResponse({ error: upsertErr.message }, 500);
      }
      return jsonResponse({
        ok: true,
        configured: provider !== 'none' && Boolean(nextSecret),
        provider,
      });
    }

    if (action === 'send_campaign') {
      const { data: integ } = await admin
        .from('owner_integrations')
        .select('*')
        .eq('id', 1)
        .maybeSingle();

      if (!integ || integ.provider === 'none' || !integ.api_key_or_webhook) {
        return jsonResponse(
          {
            error: 'Email provider not configured yet. Add a free Brevo key, Resend key, or Google Apps Script URL in Email Setup.',
            needs_setup: true,
          },
          400
        );
      }

      if ((integ.provider === 'brevo' || integ.provider === 'resend') && !integ.sender_email) {
        return jsonResponse(
          { error: 'Sender email address is required for Brevo/Resend.', needs_setup: true },
          400
        );
      }

      const { data: settings } = await admin
        .from('restaurant_settings')
        .select('*')
        .eq('id', 1)
        .maybeSingle();

      const subject = String(body.subject || '').trim();
      const headline = String(body.headline || subject).trim();
      const bodyText = String(body.body_text || '').trim();
      const promoCode = body.promo_code ? String(body.promo_code).trim().toUpperCase() : null;
      const ctaLabel = String(body.cta_label || 'Order Direct Now').trim();
      const ctaUrl = String(body.cta_url || '').trim();
      const segment = String(body.audience_segment || 'all');
      const recipients: Array<{ email: string; name: string }> = Array.isArray(body.recipients)
        ? body.recipients
            .map((r: { email?: string; name?: string }) => ({
              email: String(r?.email || '').trim(),
              name: String(r?.name || 'Guest').trim(),
            }))
            .filter((r: { email: string }) => r.email.includes('@'))
        : [];

      if (!subject || !bodyText) {
        return jsonResponse({ error: 'Subject and email body are required.' }, 400);
      }
      if (recipients.length === 0) {
        return jsonResponse({ error: 'No valid email recipients in selected audience.' }, 400);
      }

      const rName = settings?.name || 'Schnitzelz';
      const rAddr = settings?.address || '4-33324 South Fraser Way, Abbotsford, BC V2S 2B4';
      const rPhone = settings?.phone || '+1 604 758 2255';
      const senderName = integ.sender_name || rName;
      const senderEmail = integ.sender_email || '';
      const replyTo = integ.reply_to || senderEmail;

      let sentCount = 0;
      let failedCount = 0;
      let firstError: string | null = null;

      if (integ.provider === 'brevo') {
        const CHUNK = 5;
        for (let i = 0; i < recipients.length; i += CHUNK) {
          const slice = recipients.slice(i, i + CHUNK);
          const outcomes = await Promise.allSettled(
            slice.map((rec) => {
              const html = buildPromotionHtml({
                restaurantName: rName,
                restaurantAddress: rAddr,
                restaurantPhone: rPhone,
                recipientName: rec.name,
                headline,
                bodyText,
                promoCode,
                ctaLabel,
                ctaUrl,
              });
              return sendViaBrevo(
                integ.api_key_or_webhook,
                senderName,
                senderEmail,
                replyTo,
                rec.email,
                rec.name,
                subject,
                html
              );
            })
          );
          for (const out of outcomes) {
            if (out.status === 'fulfilled') sentCount++;
            else {
              failedCount++;
              if (!firstError) firstError = String(out.reason?.message || out.reason);
            }
          }
        }
      } else if (integ.provider === 'resend') {
        const fromHeader = `${senderName} <${senderEmail}>`;
        const CHUNK = 50;
        for (let i = 0; i < recipients.length; i += CHUNK) {
          const slice = recipients.slice(i, i + CHUNK);
          const batchPayload = slice.map((rec) => ({
            email: rec.email,
            name: rec.name,
            subject,
            html: buildPromotionHtml({
              restaurantName: rName,
              restaurantAddress: rAddr,
              restaurantPhone: rPhone,
              recipientName: rec.name,
              headline,
              bodyText,
              promoCode,
              ctaLabel,
              ctaUrl,
            }),
          }));
          try {
            await sendBatchViaResend(integ.api_key_or_webhook, fromHeader, replyTo, batchPayload);
            sentCount += slice.length;
          } catch (err) {
            failedCount += slice.length;
            if (!firstError) firstError = err instanceof Error ? err.message : String(err);
          }
        }
      } else if (integ.provider === 'apps_script') {
        const payloadEmails = recipients.map((rec) => ({
          to: rec.email,
          name: rec.name,
          subject,
          html: buildPromotionHtml({
            restaurantName: rName,
            restaurantAddress: rAddr,
            restaurantPhone: rPhone,
            recipientName: rec.name,
            headline,
            bodyText,
            promoCode,
            ctaLabel,
            ctaUrl,
          }),
        }));
        const hookRes = await fetch(integ.api_key_or_webhook, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            sender_name: senderName,
            reply_to: replyTo,
            emails: payloadEmails,
          }),
        });
        if (!hookRes.ok) {
          const errText = await hookRes.text();
          failedCount = recipients.length;
          firstError = `Apps Script HTTP ${hookRes.status}: ${errText.slice(0, 180)}`;
        } else {
          sentCount = recipients.length;
        }
      }

      const { data: logged } = await admin
        .from('promotion_campaigns')
        .insert({
          subject,
          headline,
          body_text: bodyText,
          promo_code: promoCode,
          audience_segment: body.is_test ? 'test' : segment,
          recipient_count: recipients.length,
          sent_count: sentCount,
          failed_count: failedCount,
          delivery_mode: `edge_${integ.provider}`,
          status: failedCount === 0 ? 'sent' : sentCount > 0 ? 'partial' : 'failed',
          error_summary: firstError,
        })
        .select()
        .single();

      return jsonResponse({
        ok: sentCount > 0,
        recipient_count: recipients.length,
        sent_count: sentCount,
        failed_count: failedCount,
        first_error: firstError,
        campaign: logged || null,
      });
    }

    return jsonResponse({ error: `Unknown action: ${String(action)}` }, 400);
  } catch (err) {
    return jsonResponse(
      { error: err instanceof Error ? err.message : 'Unexpected Edge Function error' },
      500
    );
  }
});
