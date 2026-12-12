import { CapacitorHttp, HttpResponse } from '@capacitor/core';
import { RouterSettings } from '../types/router';
import {
  buildRouterErrorHint,
  encodeFormBody,
  extractCookiesFromHeaders,
  extractHiddenInputs,
  mergeCookies,
  parseHtmlInputs,
  toBase64Utf8,
  toResponseText,
} from '../utils/httpHelpers';
import { normalizeRouterHost } from '../utils/storage';
import { RebootProgressCallback } from './zteRouterService';

const HTTP_TIMEOUT_MS = 8000;

interface TpLinkLoginFormSpec {
  hiddenFields: Record<string, string>;
  usernameField: string;
  passwordField: string;
  usesBase64Password: boolean;
}

function inspectTpLinkLoginForm(html: string): TpLinkLoginFormSpec {
  const inputs = parseHtmlInputs(html);
  const hiddenFields = extractHiddenInputs(html);

  const textInput = inputs.find(
    (input) =>
      input.type === 'text' &&
      /user|name|login/i.test(input.name)
  ) ?? inputs.find((input) => input.type === 'text');

  const passwordInput = inputs.find((input) => input.type === 'password');

  const usesBase64Password =
    /base64|encode64|btoa|Base64Encode/i.test(html) ||
    (passwordInput?.name ? /Login_Pwd|ui_?pwd/i.test(passwordInput.name) : false);

  return {
    hiddenFields,
    usernameField: textInput?.name || 'Login_Name',
    passwordField: passwordInput?.name || 'Login_Pwd',
    usesBase64Password,
  };
}

function isTpLinkLoginFailure(html: string, status: number): boolean {
  if (status === 401 || status === 403) {
    return true;
  }
  const hasLoginFormAction =
    /action\s*=\s*["'][^"']*login_security_1["']/i.test(html) ||
    /name\s*=\s*["']Login_Form["']/i.test(html);
  const hasErrorText =
    /Password\s*(?:is\s*)?(?:Error|incorrect|invalid)|Login\s*failed|Hatalı|Yanlış/i.test(html);

  return hasLoginFormAction || hasErrorText;
}

/**
 * TP-Link TD-W8961N (login_security.html / rpSys.html) login & reboot sequence:
 * 1. GET http://<IP>/login_security.html -> store cookies (SESSIONID etc.) & parse hidden form inputs
 * 2. POST http://<IP>/Forms/login_security_1 (application/x-www-form-urlencoded) with Login_Form fields
 *    (Base64-encoding password when required, plus hidden inputs)
 * 3. GET http://<IP>/maintenance/tools_system.htm (or rpSys.html frame) -> read hidden tokens/inputs
 * 4. POST http://<IP>/Forms/tools_system_1 with hidden inputs & restoreFlag=0
 */
export async function rebootTpLinkW8961NRouter(
  settings: RouterSettings,
  onProgress: RebootProgressCallback
): Promise<void> {
  const host = normalizeRouterHost(settings.ipAddress);
  if (!host) {
    throw new Error('Modem IP adresi geçersiz. Lütfen ayarlardan IP adresini kontrol edin.');
  }

  if (!settings.username.trim()) {
    throw new Error('Kullanıcı adı boş bırakılamaz.');
  }

  const baseUrl = `http://${host}`;
  const loginPageUrl = `${baseUrl}/login_security.html`;
  const loginPostUrl = `${baseUrl}/Forms/login_security_1`;
  let cookieJar = '';

  // Step 1: Fetch login_security.html and extract cookies & hidden inputs
  onProgress(
    'fetching_login_token',
    'TP-Link login_security.html sayfasından çerezler ve form alanları okunuyor...'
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

  cookieJar = mergeCookies(cookieJar, extractCookiesFromHeaders(loginPageResponse.headers));
  const loginHtml = toResponseText(loginPageResponse);
  let formSpec = inspectTpLinkLoginForm(loginHtml);

  // Step 2: Submit TP-Link Login_Form to /Forms/login_security_1
  onProgress('authenticating', 'TP-Link modem arayüzüne giriş yapılıyor...');

  const submitLogin = async (spec: TpLinkLoginFormSpec, encodeBase64: boolean): Promise<HttpResponse> => {
    const encodedPassword = encodeBase64
      ? toBase64Utf8(settings.password)
      : settings.password;

    const formPayload: Record<string, string> = {
      ...spec.hiddenFields,
      [spec.usernameField]: settings.username.trim(),
      [spec.passwordField]: encodedPassword,
    };

    const headers: Record<string, string> = {
      'Content-Type': 'application/x-www-form-urlencoded',
      Referer: loginPageUrl,
      Origin: baseUrl,
    };
    if (cookieJar) {
      headers.Cookie = cookieJar;
    }

    return CapacitorHttp.post({
      url: loginPostUrl,
      headers,
      data: encodeFormBody(formPayload),
      connectTimeout: HTTP_TIMEOUT_MS,
      readTimeout: HTTP_TIMEOUT_MS,
    });
  };

  let loginPostResponse: HttpResponse;
  try {
    loginPostResponse = await submitLogin(formSpec, formSpec.usesBase64Password);
  } catch (err) {
    throw new Error(buildRouterErrorHint(err, baseUrl));
  }

  cookieJar = mergeCookies(cookieJar, extractCookiesFromHeaders(loginPostResponse.headers));
  let postHtml = toResponseText(loginPostResponse);

  // If rejected while still showing Login_Form, retry once with alternate password encoding (Base64 vs plain)
  if (isTpLinkLoginFailure(postHtml, loginPostResponse.status)) {
    const refreshedSpec = inspectTpLinkLoginForm(postHtml);
    const retrySpec =
      Object.keys(refreshedSpec.hiddenFields).length > 0 ? refreshedSpec : formSpec;

    try {
      const retryResponse = await submitLogin(retrySpec, !formSpec.usesBase64Password);
      cookieJar = mergeCookies(cookieJar, extractCookiesFromHeaders(retryResponse.headers));
      const retryHtml = toResponseText(retryResponse);

      if (isTpLinkLoginFailure(retryHtml, retryResponse.status)) {
        throw new Error(
          'TP-Link modem girişi başarısız. Kullanıcı adı veya şifreyi ayarlardan kontrol edin.'
        );
      }
      postHtml = retryHtml;
    } catch (err) {
      if (err instanceof Error && err.message.includes('girişi başarısız')) {
        throw err;
      }
      throw new Error(buildRouterErrorHint(err, baseUrl));
    }
  }

  // Step 3: Fetch /maintenance/tools_system.htm (or discover via /rpSys.html frame) and extract hidden tokens
  onProgress(
    'fetching_session_token',
    'Bakım sayfasından (tools_system.htm) gizli oturum alanları alınıyor...'
  );

  const toolsSystemUrl = `${baseUrl}/maintenance/tools_system.htm`;
  const rpSysUrl = `${baseUrl}/rpSys.html`;

  let rebootPageUrl = toolsSystemUrl;
  let toolsHtml = '';

  const authHeaders: Record<string, string> = {
    Referer: rpSysUrl,
  };
  if (cookieJar) {
    authHeaders.Cookie = cookieJar;
  }

  try {
    const toolsRes = await CapacitorHttp.get({
      url: toolsSystemUrl,
      headers: authHeaders,
      connectTimeout: HTTP_TIMEOUT_MS,
      readTimeout: HTTP_TIMEOUT_MS,
    });
    cookieJar = mergeCookies(cookieJar, extractCookiesFromHeaders(toolsRes.headers));
    toolsHtml = toResponseText(toolsRes);
  } catch {
    // Fallback below will inspect rpSys.html
  }

  const toolsLooksValid =
    toolsHtml.length > 0 &&
    (/tools_system_1|restoreFlag/i.test(toolsHtml) ||
      Object.keys(extractHiddenInputs(toolsHtml)).length > 0) &&
    !isTpLinkLoginFailure(toolsHtml, 200);

  if (!toolsLooksValid) {
    try {
      const rpRes = await CapacitorHttp.get({
        url: rpSysUrl,
        headers: cookieJar ? { Cookie: cookieJar, Referer: loginPageUrl } : { Referer: loginPageUrl },
        connectTimeout: HTTP_TIMEOUT_MS,
        readTimeout: HTTP_TIMEOUT_MS,
      });
      cookieJar = mergeCookies(cookieJar, extractCookiesFromHeaders(rpRes.headers));
      const rpHtml = toResponseText(rpRes);

      if (isTpLinkLoginFailure(rpHtml, rpRes.status)) {
        throw new Error(
          'TP-Link oturumu doğrulanamadı (SESSIONID geçersiz). Kullanıcı adı veya şifreyi kontrol edin.'
        );
      }

      const frameMatch = rpHtml.match(
        /<(?:i?frame)[^>]*\bsrc\s*=\s*["']([^"']*(?:tools_system|maintenance|system|reboot)[^"']*)["']/i
      );
      const targetPath = frameMatch?.[1]
        ? frameMatch[1].startsWith('/')
          ? frameMatch[1]
          : `/${frameMatch[1]}`
        : '/maintenance/tools_system.htm';

      rebootPageUrl = `${baseUrl}${targetPath}`;
      const frameRes = await CapacitorHttp.get({
        url: rebootPageUrl,
        headers: cookieJar ? { Cookie: cookieJar, Referer: rpSysUrl } : { Referer: rpSysUrl },
        connectTimeout: HTTP_TIMEOUT_MS,
        readTimeout: HTTP_TIMEOUT_MS,
      });
      cookieJar = mergeCookies(cookieJar, extractCookiesFromHeaders(frameRes.headers));
      toolsHtml = toResponseText(frameRes);
    } catch (err) {
      if (err instanceof Error && err.message.includes('oturumu doğrulanamadı')) {
        throw err;
      }
      throw new Error(buildRouterErrorHint(err, baseUrl));
    }
  }

  if (isTpLinkLoginFailure(toolsHtml, 200)) {
    throw new Error(
      'TP-Link yeniden başlatma sayfasına erişilemedi. Oturum açma yetkisi doğrulanamadı.'
    );
  }

  const hiddenTokens = extractHiddenInputs(toolsHtml);

  // Step 4: POST /Forms/tools_system_1 with hidden tokens & restoreFlag=0
  onProgress('sending_reboot', 'TP-Link modeme yeniden başlatma komutu (restoreFlag=0) gönderiliyor...');

  const rebootActionMatch = toolsHtml.match(
    /action\s*=\s*["']([^"']*Forms\/tools_system[^"']*)["']/i
  );
  const rebootPostPath = rebootActionMatch?.[1]
    ? rebootActionMatch[1].startsWith('/')
      ? rebootActionMatch[1]
      : `/${rebootActionMatch[1]}`
    : '/Forms/tools_system_1';
  const rebootPostUrl = `${baseUrl}${rebootPostPath}`;

  const rebootHeaders: Record<string, string> = {
    'Content-Type': 'application/x-www-form-urlencoded',
    Referer: rebootPageUrl,
    Origin: baseUrl,
  };
  if (cookieJar) {
    rebootHeaders.Cookie = cookieJar;
  }

  const rebootPayload: Record<string, string> = {
    ...hiddenTokens,
    restoreFlag: '0',
  };

  try {
    const rebootRes = await CapacitorHttp.post({
      url: rebootPostUrl,
      headers: rebootHeaders,
      data: encodeFormBody(rebootPayload),
      connectTimeout: HTTP_TIMEOUT_MS,
      readTimeout: HTTP_TIMEOUT_MS,
    });

    if (rebootRes.status >= 400) {
      throw new Error(`TP-Link yeniden başlatma isteği reddedildi (HTTP ${rebootRes.status}).`);
    }
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err ?? '');
    if (!/reset|closed|eof|broken pipe/i.test(msg)) {
      throw new Error(buildRouterErrorHint(err, baseUrl));
    }
  }
}
