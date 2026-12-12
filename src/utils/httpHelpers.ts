import { Capacitor, HttpResponse } from '@capacitor/core';

export function extractCookiesFromHeaders(headers: Record<string, string> | undefined): string {
  if (!headers) return '';
  const cookieValues: string[] = [];

  for (const [key, rawValue] of Object.entries(headers)) {
    if (key.toLowerCase() === 'set-cookie' && rawValue) {
      const entries = Array.isArray(rawValue)
        ? rawValue
        : String(rawValue).split(/\r?\n|,(?=[^;]+=[^;]+)/);
      for (const part of entries) {
        const trimmed = String(part).trim();
        if (!trimmed) continue;
        // Skip explicit cookie deletion directives (expires in 1970 or Max-Age=0)
        if (/expires=[^;]*1970|max-age=0/i.test(trimmed)) {
          continue;
        }
        const pair = trimmed.split(';')[0]?.trim();
        if (pair) {
          cookieValues.push(pair);
        }
      }
    }
  }
  return cookieValues.join('; ');
}

export function mergeCookies(existing: string, incoming: string): string {
  if (!incoming) return existing;
  if (!existing) return incoming;

  const map = new Map<string, string>();
  for (const entry of [...existing.split(';'), ...incoming.split(';')]) {
    const trimmed = entry.trim();
    if (!trimmed) continue;
    const eqIndex = trimmed.indexOf('=');
    if (eqIndex > 0) {
      map.set(trimmed.slice(0, eqIndex).trim(), trimmed.slice(eqIndex + 1).trim());
    }
  }
  return Array.from(map.entries())
    .map(([k, v]) => `${k}=${v}`)
    .join('; ');
}

export function toResponseText(response: HttpResponse): string {
  if (typeof response.data === 'string') {
    return response.data;
  }
  if (response.data == null) {
    return '';
  }
  try {
    return JSON.stringify(response.data);
  } catch {
    return String(response.data);
  }
}

export function encodeFormBody(fields: Record<string, string>): string {
  return Object.entries(fields)
    .map(([k, v]) => `${encodeURIComponent(k)}=${encodeURIComponent(v)}`)
    .join('&');
}

export function toBase64Utf8(value: string): string {
  const bytes = new TextEncoder().encode(value);
  let binary = '';
  for (let i = 0; i < bytes.length; i++) {
    binary += String.fromCharCode(bytes[i]);
  }
  return btoa(binary);
}

export interface ParsedHtmlInput {
  name: string;
  value: string;
  type: string;
}

export function parseHtmlInputs(html: string): ParsedHtmlInput[] {
  const inputs: ParsedHtmlInput[] = [];
  const inputRegex = /<input\b([^>]*?)\/?>/gi;
  let match: RegExpExecArray | null;

  while ((match = inputRegex.exec(html)) !== null) {
    const attrs = match[1];
    const nameMatch = attrs.match(/\bname\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s>]+))/i);
    const name = (nameMatch?.[1] ?? nameMatch?.[2] ?? nameMatch?.[3] ?? '').trim();
    if (!name) continue;

    const valueMatch = attrs.match(/\bvalue\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s>]+))/i);
    const value = valueMatch?.[1] ?? valueMatch?.[2] ?? valueMatch?.[3] ?? '';

    const typeMatch = attrs.match(/\btype\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s>]+))/i);
    const type = (typeMatch?.[1] ?? typeMatch?.[2] ?? typeMatch?.[3] ?? 'text').toLowerCase();

    inputs.push({ name, value, type });
  }

  return inputs;
}

export function extractHiddenInputs(html: string): Record<string, string> {
  const hiddenFields: Record<string, string> = {};
  for (const input of parseHtmlInputs(html)) {
    if (input.type === 'hidden') {
      hiddenFields[input.name] = input.value;
    }
  }
  return hiddenFields;
}

export function buildRouterErrorHint(error: unknown, routerBaseUrl: string): string {
  const rawMessage = error instanceof Error ? error.message : String(error ?? '');
  const isBrowser = !Capacitor.isNativePlatform();

  if (isBrowser) {
    return `${routerBaseUrl} adresine tarayıcı önizlemesinden erişilemedi (${rawMessage || 'CORS / yerel ağ engeli'}). Android cihazda CapacitorHttp üzerinden yerel ağa doğrudan bağlanır.`;
  }

  if (/timeout|timed out/i.test(rawMessage)) {
    return `Modeme bağlanırken zaman aşımı oluştu (${routerBaseUrl}). Telefonun modem Wi-Fi ağına bağlı olduğundan emin olun.`;
  }

  if (/cleartext|network|connect|refused|unreachable/i.test(rawMessage)) {
    return `Modem IP adresine (${routerBaseUrl}) ulaşılamıyor. Wi-Fi bağlantısını ve IP ayarını kontrol edin.`;
  }

  return rawMessage || 'Modem ile iletişim sırasında beklenmeyen bir hata oluştu.';
}
