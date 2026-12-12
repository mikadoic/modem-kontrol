import { CapacitorHttp, HttpResponse } from '@capacitor/core';
import { RouterSettings } from '../types/router';
import {
  buildRouterErrorHint,
  encodeFormBody,
  extractCookiesFromHeaders,
  mergeCookies,
  toResponseText,
} from '../utils/httpHelpers';
import { normalizeRouterHost } from '../utils/storage';
import { RebootProgressCallback } from './zteRouterService';

const HTTP_TIMEOUT_MS = 8000;
const TP_LINK_MASKED_LOGIN_PWD = 'Ha2S+eOKqmzA6nrlmTeh7w==';

interface TpLinkCookies {
  c0: string;
  c1: string;
  rawJar: string;
}

export function md5(str: string): string {
  const bytes = new TextEncoder().encode(str);
  const bitLen = bytes.length * 8;
  const paddedLen = (((bytes.length + 8) >> 6) + 1) << 6;
  const padded = new Uint8Array(paddedLen);
  padded.set(bytes);
  padded[bytes.length] = 0x80;

  const view = new DataView(padded.buffer);
  view.setUint32(paddedLen - 8, bitLen >>> 0, true);
  view.setUint32(paddedLen - 4, Math.floor(bitLen / 0x100000000), true);

  const s = [
    7, 12, 17, 22, 7, 12, 17, 22, 7, 12, 17, 22, 7, 12, 17, 22,
    5, 9, 14, 20, 5, 9, 14, 20, 5, 9, 14, 20, 5, 9, 14, 20,
    4, 11, 16, 23, 4, 11, 16, 23, 4, 11, 16, 23, 4, 11, 16, 23,
    6, 10, 15, 21, 6, 10, 15, 21, 6, 10, 15, 21, 6, 10, 15, 21,
  ];

  const k = new Uint32Array(64);
  for (let i = 0; i < 64; i++) {
    k[i] = Math.floor(Math.abs(Math.sin(i + 1)) * 0x100000000) >>> 0;
  }

  let a0 = 0x67452301;
  let b0 = 0xefcdab89;
  let c0 = 0x98badcfe;
  let d0 = 0x10325476;

  const m = new Uint32Array(16);

  for (let offset = 0; offset < paddedLen; offset += 64) {
    for (let i = 0; i < 16; i++) {
      m[i] = view.getUint32(offset + i * 4, true);
    }

    let a = a0;
    let b = b0;
    let c = c0;
    let d = d0;

    for (let i = 0; i < 64; i++) {
      let f = 0;
      let g = 0;

      if (i < 16) {
        f = (b & c) | (~b & d);
        g = i;
      } else if (i < 32) {
        f = (d & b) | (~d & c);
        g = (5 * i + 1) % 16;
      } else if (i < 48) {
        f = b ^ c ^ d;
        g = (3 * i + 5) % 16;
      } else {
        f = c ^ (b | ~d);
        g = (7 * i) % 16;
      }

      const temp = d;
      d = c;
      c = b;
      const sum = (a + f + k[i] + m[g]) >>> 0;
      const rotated = ((sum << s[i]) | (sum >>> (32 - s[i]))) >>> 0;
      b = (b + rotated) >>> 0;
      a = temp;
    }

    a0 = (a0 + a) >>> 0;
    b0 = (b0 + b) >>> 0;
    c0 = (c0 + c) >>> 0;
    d0 = (d0 + d) >>> 0;
  }

  const toHexLE = (word: number): string => {
    let hex = '';
    for (let i = 0; i < 4; i++) {
      hex += ((word >>> (i * 8)) & 0xff).toString(16).padStart(2, '0');
    }
    return hex;
  };

  return `${toHexLE(a0)}${toHexLE(b0)}${toHexLE(c0)}${toHexLE(d0)}`;
}

function parseCookieMap(cookieHeader: string): Map<string, string> {
  const map = new Map<string, string>();
  if (!cookieHeader) return map;

  for (const part of cookieHeader.split(';')) {
    const trimmed = part.trim();
    if (!trimmed) continue;
    const eqIndex = trimmed.indexOf('=');
    if (eqIndex > 0) {
      const name = trimmed.slice(0, eqIndex).trim();
      const value = trimmed.slice(eqIndex + 1).trim();
      map.set(name, value);
    }
  }
  return map;
}

function updateTpLinkCookies(
  current: TpLinkCookies,
  headers: Record<string, string> | undefined
): TpLinkCookies {
  const incoming = extractCookiesFromHeaders(headers);
  if (!incoming) return current;

  const mergedJar = mergeCookies(current.rawJar, incoming);
  const map = parseCookieMap(mergedJar);

  return {
    c0: map.get('C0') ?? current.c0,
    c1: map.get('C1') ?? current.c1,
    rawJar: mergedJar,
  };
}

function buildCookieHeader(cookies: TpLinkCookies): string {
  const pairs: string[] = [];
  if (cookies.c0) pairs.push(`C0=${cookies.c0}`);
  if (cookies.c1) pairs.push(`C1=${cookies.c1}`);

  const map = parseCookieMap(cookies.rawJar);
  for (const [k, v] of map.entries()) {
    if (k !== 'C0' && k !== 'C1') {
      pairs.push(`${k}=${v}`);
    }
  }
  return pairs.join('; ');
}

export async function rebootTpLinkW8961NRouter(
  settings: RouterSettings,
  onProgress: RebootProgressCallback
): Promise<void> {
  const host = normalizeRouterHost(settings.ipAddress);
  if (!host) {
    throw new Error('Modem IP adresi geçersiz. Lütfen ayarlardan IP adresini kontrol edin.');
  }

  const trimmedUsername = settings.username.trim();
  if (!trimmedUsername) {
    throw new Error('Kullanıcı adı boş bırakılamaz.');
  }

  const baseUrl = `http://${host}`;
  const loginPageUrl = `${baseUrl}/login_security.html`;
  const loginPostUrl = `${baseUrl}/Forms/login_security_1`;
  const rpSysUrl = `${baseUrl}/rpSys.html`;
  const toolsSystemUrl = `${baseUrl}/maintenance/tools_system.htm`;
  const toolsPostUrl = `${baseUrl}/Forms/tools_system_1`;

  let cookies: TpLinkCookies = {
    c0: '',
    c1: '',
    rawJar: '',
  };

  onProgress(
    'fetching_login_token',
    'TP-Link login_security.html sayfasından C0 ve C1 çerezleri alınıyor...'
  );

  let loginPageResponse: HttpResponse;
  try {
    loginPageResponse = await CapacitorHttp.get({
      url: loginPageUrl,
      connectTimeout: HTTP_TIMEOUT_MS,
      readTimeout: HTTP_TIMEOUT_MS,
    });
  } catch (err) {
    throw new Error(buildRouterErrorHint(err, baseUrl));
  }

  cookies = updateTpLinkCookies(cookies, loginPageResponse.headers);

  onProgress('authenticating', 'MD5 özeti hesaplanıyor ve TP-Link modeme giriş yapılıyor...');

  const md5Username = md5(trimmedUsername);
  const md5Password = md5(settings.password);

  // TrendChip/TP-Link TD-W8961N oturum açıldıktan sonra C0=MD5(username) ve C1=MD5(password) çerezlerini kullanır
  const initialCookieHeader = buildCookieHeader(cookies);
  const loginHeaders: Record<string, string> = {
    'Content-Type': 'application/x-www-form-urlencoded',
    Referer: loginPageUrl,
    Origin: baseUrl,
  };
  if (initialCookieHeader) {
    loginHeaders.Cookie = initialCookieHeader;
  }

  const loginBody = encodeFormBody({
    tipsFlag: '0',
    timevalue: '0',
    Login_Name: trimmedUsername,
    Login_Pwd: TP_LINK_MASKED_LOGIN_PWD,
    uiWebLoginhiddenUsername: md5Username,
    uiWebLoginhiddenPassword: md5Password,
  });

  let loginPostResponse: HttpResponse;
  try {
    loginPostResponse = await CapacitorHttp.post({
      url: loginPostUrl,
      headers: loginHeaders,
      data: loginBody,
      connectTimeout: HTTP_TIMEOUT_MS,
      readTimeout: HTTP_TIMEOUT_MS,
    });
  } catch (err) {
    throw new Error(buildRouterErrorHint(err, baseUrl));
  }

  cookies = updateTpLinkCookies(cookies, loginPostResponse.headers);

  // Sunucu yanıt başlığından yeni C0/C1 çerezleri alınamadıysa MD5 değerleriyle güncelle
  if (!cookies.c0 || cookies.c0 === 'N00') {
    cookies.c0 = md5Username;
  }
  if (!cookies.c1 || cookies.c1 === 'N00') {
    cookies.c1 = md5Password;
  }

  const activeCookieHeader = buildCookieHeader(cookies);

  let rpResponse: HttpResponse;
  try {
    rpResponse = await CapacitorHttp.get({
      url: rpSysUrl,
      headers: {
        Cookie: activeCookieHeader,
        Referer: loginPageUrl,
      },
      connectTimeout: HTTP_TIMEOUT_MS,
      readTimeout: HTTP_TIMEOUT_MS,
    });
  } catch (err) {
    throw new Error(buildRouterErrorHint(err, baseUrl));
  }

  cookies = updateTpLinkCookies(cookies, rpResponse.headers);
  const rpHtml = toResponseText(rpResponse.data);

  if (rpHtml.includes('Login_Form') || rpHtml.includes('login_security_1')) {
    throw new Error(
      'TP-Link modem girişi başarısız (oturum doğrulanamadı). Kullanıcı adı veya şifreyi kontrol edin.'
    );
  }

  // Adım 4: Bakım -> Yeniden Başlat sayfasını ziyaret et ve komutu gönder
  onProgress('rebooting', 'TP-Link yeniden başlatma komutu gönderiliyor...');

  const finalCookieHeader = buildCookieHeader(cookies);

  try {
    await CapacitorHttp.get({
      url: toolsSystemUrl,
      headers: {
        Cookie: finalCookieHeader,
        Referer: rpSysUrl,
      },
      connectTimeout: HTTP_TIMEOUT_MS,
      readTimeout: HTTP_TIMEOUT_MS,
    });
  } catch (err) {
    throw new Error(buildRouterErrorHint(err, baseUrl));
  }

  let rebootResponse: HttpResponse;
  try {
    rebootResponse = await CapacitorHttp.post({
      url: toolsPostUrl,
      headers: {
        'Content-Type': 'application/x-www-form-urlencoded',
        Cookie: finalCookieHeader,
        Referer: toolsSystemUrl,
        Origin: baseUrl,
      },
      data: 'restoreFlag=0',
      connectTimeout: HTTP_TIMEOUT_MS,
      readTimeout: HTTP_TIMEOUT_MS,
    });
  } catch (err) {
    // Modem komutu alır almaz bağlantıyı keserse ağ kopması normaldir, başarılı say
    const msg = err instanceof Error ? err.message.toLowerCase() : String(err).toLowerCase();
    if (msg.includes('reset') || msg.includes('eof') || msg.includes('closed') || msg.includes('timeout')) {
      return;
    }
    throw new Error(buildRouterErrorHint(err, baseUrl));
  }

  const rebootHtml = toResponseText(rebootResponse.data);
  if (rebootHtml.includes('Login_Form') || rebootHtml.includes('login_security_1')) {
    throw new Error('Oturum süresi dolduğu için TP-Link yeniden başlatma komutu reddedildi.');
  }
}
