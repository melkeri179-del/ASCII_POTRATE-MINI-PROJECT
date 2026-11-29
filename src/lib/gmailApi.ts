export interface GmailAttachmentInfo {
  attachmentId: string;
  filename: string;
  mimeType: string;
  size: number;
}

export interface GmailMessageSummary {
  id: string;
  threadId: string;
  subject: string;
  from: string;
  date: string;
  snippet: string;
  attachments: GmailAttachmentInfo[];
}

interface GmailPart {
  partId?: string;
  mimeType?: string;
  filename?: string;
  body?: {
    attachmentId?: string;
    size?: number;
    data?: string;
  };
  parts?: GmailPart[];
}

interface GmailMessageResponse {
  id: string;
  threadId: string;
  snippet?: string;
  payload?: {
    headers?: { name: string; value: string }[];
    parts?: GmailPart[];
    mimeType?: string;
    filename?: string;
    body?: { attachmentId?: string; size?: number };
  };
}

function encodeBase64Url(bytes: Uint8Array): string {
  let binary = '';
  const chunkSize = 0x8000;
  for (let i = 0; i < bytes.length; i += chunkSize) {
    const slice = bytes.subarray(i, i + chunkSize);
    binary += String.fromCharCode(...slice);
  }
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

function base64ToStandard(base64Url: string): string {
  const padded = base64Url.replace(/-/g, '+').replace(/_/g, '/');
  const padLen = (4 - (padded.length % 4)) % 4;
  return padded + '='.repeat(padLen);
}

function collectImageAttachments(part: GmailPart | undefined, acc: GmailAttachmentInfo[]) {
  if (!part) return;
  if (
    part.filename &&
    part.mimeType?.startsWith('image/') &&
    part.body?.attachmentId
  ) {
    acc.push({
      attachmentId: part.body.attachmentId,
      filename: part.filename,
      mimeType: part.mimeType,
      size: part.body.size ?? 0,
    });
  }
  if (part.parts) {
    for (const child of part.parts) {
      collectImageAttachments(child, acc);
    }
  }
}

export async function listGmailMessages(
  accessToken: string,
  query = '',
  maxResults = 15
): Promise<GmailMessageSummary[]> {
  const params = new URLSearchParams({
    maxResults: String(maxResults),
  });
  if (query.trim()) {
    params.set('q', query.trim());
  }

  const listRes = await fetch(
    `https://gmail.googleapis.com/gmail/v1/users/me/messages?${params.toString()}`,
    {
      headers: { Authorization: `Bearer ${accessToken}` },
    }
  );

  if (!listRes.ok) {
    const errText = await listRes.text();
    throw new Error(`Gmail API error (${listRes.status}): ${errText}`);
  }

  const listData = (await listRes.json()) as {
    messages?: { id: string; threadId: string }[];
  };

  const items = listData.messages ?? [];
  if (items.length === 0) return [];

  const details = await Promise.all(
    items.map(async (item) => {
      const msgRes = await fetch(
        `https://gmail.googleapis.com/gmail/v1/users/me/messages/${item.id}?format=full`,
        {
          headers: { Authorization: `Bearer ${accessToken}` },
        }
      );
      if (!msgRes.ok) return null;
      const msg = (await msgRes.json()) as GmailMessageResponse;
      const headers = msg.payload?.headers ?? [];
      const getHeader = (name: string) =>
        headers.find((h) => h.name.toLowerCase() === name.toLowerCase())?.value ?? '';

      const attachments: GmailAttachmentInfo[] = [];
      collectImageAttachments(msg.payload as GmailPart, attachments);

      return {
        id: msg.id,
        threadId: msg.threadId,
        subject: getHeader('Subject') || '(No subject)',
        from: getHeader('From') || 'Unknown sender',
        date: getHeader('Date'),
        snippet: msg.snippet ?? '',
        attachments,
      } satisfies GmailMessageSummary;
    })
  );

  return details.filter((d): d is GmailMessageSummary => d !== null);
}

export async function fetchGmailAttachmentUrl(
  accessToken: string,
  messageId: string,
  attachmentId: string,
  mimeType: string
): Promise<string> {
  const res = await fetch(
    `https://gmail.googleapis.com/gmail/v1/users/me/messages/${messageId}/attachments/${attachmentId}`,
    {
      headers: { Authorization: `Bearer ${accessToken}` },
    }
  );

  if (!res.ok) {
    throw new Error(`Failed to fetch attachment (${res.status}).`);
  }

  const data = (await res.json()) as { data?: string };
  if (!data.data) {
    throw new Error('Attachment payload was empty.');
  }

  const standardB64 = base64ToStandard(data.data);
  const binaryStr = atob(standardB64);
  const bytes = new Uint8Array(binaryStr.length);
  for (let i = 0; i < binaryStr.length; i++) {
    bytes[i] = binaryStr.charCodeAt(i);
  }

  const blob = new Blob([bytes], { type: mimeType });
  return URL.createObjectURL(blob);
}

export async function sendPortraitEmail(params: {
  accessToken: string;
  to: string;
  subject: string;
  messageBody: string;
  pngDataUrl: string;
  asciiArt?: string;
}): Promise<{ id: string }> {
  const { accessToken, to, subject, messageBody, pngDataUrl, asciiArt } = params;
  const boundary = `living_ascii_${Date.now().toString(36)}`;
  const pngBase64 = pngDataUrl.replace(/^data:image\/png;base64,/, '');

  const textParts = [messageBody.trim()];
  if (asciiArt && asciiArt.trim()) {
    textParts.push('', asciiArt);
  }
  const fullText = textParts.filter((line, i) => i === 0 ? line.length > 0 : true).join('\r\n');

  const safeSubject = subject.replace(/[\r\n]+/g, ' ').trim() || 'Living ASCII Portrait';
  const safeTo = to.replace(/[\r\n]+/g, '').trim();

  const mimeLines = [
    `To: ${safeTo}`,
    `Subject: ${safeSubject}`,
    'MIME-Version: 1.0',
    `Content-Type: multipart/mixed; boundary="${boundary}"`,
    '',
    `--${boundary}`,
    'Content-Type: text/plain; charset="UTF-8"',
    'Content-Transfer-Encoding: 7bit',
    '',
    fullText,
    '',
    `--${boundary}`,
    'Content-Type: image/png; name="living-portrait.png"',
    'Content-Transfer-Encoding: base64',
    'Content-Disposition: attachment; filename="living-portrait.png"',
    '',
    pngBase64.match(/.{1,76}/g)?.join('\r\n') ?? pngBase64,
    '',
    `--${boundary}--`,
  ];

  const encoder = new TextEncoder();
  const rawBytes = encoder.encode(mimeLines.join('\r\n'));
  const raw = encodeBase64Url(rawBytes);

  const res = await fetch(
    'https://gmail.googleapis.com/gmail/v1/users/me/messages/send',
    {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${accessToken}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ raw }),
    }
  );

  if (!res.ok) {
    const errText = await res.text();
    throw new Error(`Failed to send email (${res.status}): ${errText}`);
  }

  return (await res.json()) as { id: string };
}
