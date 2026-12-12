import { Capacitor, PluginListenerHandle } from '@capacitor/core';
import { InAppBrowser, ToolBarType } from '@capgo/inappbrowser';
import { LiveStepNumber, RouterModel, RouterSettings } from '../types/router';
import { normalizeRouterHost } from '../utils/storage';

export const LIVE_AUTOMATION_STEPS: Array<{ step: LiveStepNumber; label: string }> = [
  { step: 1, label: '1. Giriş sayfası açıldı' },
  { step: 2, label: '2. Şifre girildi' },
  { step: 3, label: '3. Yeniden başlatma sayfasına gidildi' },
  { step: 4, label: '4. Komut onaylandı' },
];

export interface LiveAutomationCallbacks {
  onStep: (step: LiveStepNumber, statusLine: string) => void;
  onUrlChange: (url: string) => void;
  onCompleted: () => void;
  onClosed: () => void;
  onError: (message: string) => void;
}

export interface LiveAutomationSession {
  close: () => Promise<void>;
}

function buildOverlayHelperScript(): string {
  return `
    var showStepBanner = function (text) {
      try {
        var doc = document;
        if (!doc || !doc.body) return;
        var el = doc.getElementById('__modem_live_step_bar');
        if (!el) {
          el = doc.createElement('div');
          el.id = '__modem_live_step_bar';
          el.style.cssText = 'position:fixed;left:12px;right:12px;bottom:14px;z-index:2147483647;background:#0f172a;color:#f8fafc;padding:10px 14px;border-radius:12px;font-family:sans-serif;font-size:13px;font-weight:600;box-shadow:0 8px 24px rgba(15,23,42,0.35);border:1px solid rgba(56,189,248,0.45);';
          doc.body.appendChild(el);
        }
        el.textContent = text;
      } catch (_) {}
    };
  `;
}

function buildTpLinkAutomationScript(username: string, password: string): string {
  const safeUser = JSON.stringify(username);
  const safePass = JSON.stringify(password);

  return `
    (function () {
      try {
        if (window.__modemAutoActionDone || window.__modemAutoLoopActive) {
          return;
        }
        window.__modemAutoLoopActive = true;

        var sendMsg = function (payload) {
          if (window.mobileApp && typeof window.mobileApp.postMessage === 'function') {
            window.mobileApp.postMessage(payload);
          }
        };
        ${buildOverlayHelperScript()}

        window.alert = function () {};
        window.confirm = function () { return true; };

        var maxAttempts = 25; // 25 * 400ms = 10 seconds max
        var attempts = 0;

        var stopLoop = function () {
          window.__modemAutoLoopActive = false;
          if (window.__modemAutoTimer) {
            clearInterval(window.__modemAutoTimer);
            window.__modemAutoTimer = null;
          }
        };

        var checkAndRun = function () {
          attempts++;
          if (window.__modemAutoActionDone) {
            stopLoop();
            return;
          }

          var href = (window.location && window.location.href) ? window.location.href : '';

          if (href.indexOf('progress.htm') !== -1 || href.indexOf('Forms/tools_system_1') !== -1) {
            window.__modemAutoActionDone = true;
            stopLoop();
            showStepBanner('4. Komut onaylandı · WebView 3 sn içinde kapatılıyor...');
            sendMsg({ type: 'step', step: 4, statusLine: '4. Komut onaylandı', completed: true });
            return;
          }

          // 1. Login form check
          var nameInput = document.querySelector('input[name="Login_Name"]');
          var pwdInput = document.querySelector('input[name="Login_Pwd"]');
          if (nameInput && pwdInput) {
            window.__modemAutoActionDone = true;
            stopLoop();

            sendMsg({ type: 'step', step: 1, statusLine: '1. Giriş sayfası açıldı' });
            showStepBanner('1. Giriş sayfası açıldı -> 2. Şifre giriliyor...');

            nameInput.focus();
            nameInput.value = ${safeUser};
            nameInput.dispatchEvent(new Event('input', { bubbles: true }));
            nameInput.dispatchEvent(new Event('change', { bubbles: true }));

            pwdInput.focus();
            pwdInput.value = ${safePass};
            pwdInput.dispatchEvent(new Event('input', { bubbles: true }));
            pwdInput.dispatchEvent(new Event('change', { bubbles: true }));

            sendMsg({ type: 'step', step: 2, statusLine: '2. Şifre girildi' });
            showStepBanner('2. Şifre girildi -> Giriş yapılıyor...');

            setTimeout(function () {
              if (typeof window.checkForm === 'function') {
                window.checkForm();
              } else {
                var loginBtn = document.querySelector('input[name="texttpLoginBtn"]');
                if (loginBtn && typeof loginBtn.click === 'function') {
                  loginBtn.click();
                } else {
                  var fallbackBtn = document.querySelector('input[type="submit"], button[type="submit"]');
                  if (fallbackBtn && typeof fallbackBtn.click === 'function') {
                    fallbackBtn.click();
                  } else if (document.Login_Form && typeof document.Login_Form.submit === 'function') {
                    document.Login_Form.submit();
                  }
                }
              }
            }, 150);
            return;
          }

          // 2. tools_system.htm reboot form check
          var restoreZero = document.querySelector('input[name="restoreFlag"][value="0"]');
          var anyRestore = document.querySelector('input[name="restoreFlag"]');
          if (href.indexOf('tools_system.htm') !== -1 || anyRestore) {
            window.__modemAutoActionDone = true;
            stopLoop();

            window.confirm = function () { return true; };
            window.alert = function () {};

            sendMsg({ type: 'step', step: 3, statusLine: '3. Yeniden başlatma sayfasına gidildi' });
            showStepBanner('3. Yeniden başlatma sayfasına gidildi -> Komut gönderiliyor...');

            if (restoreZero) {
              restoreZero.checked = true;
              restoreZero.dispatchEvent(new Event('change', { bubbles: true }));
              if (typeof restoreZero.click === 'function') {
                restoreZero.click();
              }
            }

            setTimeout(function () {
              sendMsg({ type: 'step', step: 4, statusLine: '4. Komut onaylandı', completed: true });
              showStepBanner('4. Komut onaylandı · WebView 3 sn içinde kapatılıyor...');

              var targetForm = (restoreZero && restoreZero.form) ? restoreZero.form : document.forms[0];
              var submitBtn = document.querySelector(
                'input[name*="restart" i], input[value*="Restart" i], input[value*="Reboot" i], input[value*="Yeniden" i], input[type="submit"], button[type="submit"]'
              );

              if (typeof window.doClick === 'function') {
                window.doClick();
              } else if (submitBtn && typeof submitBtn.click === 'function') {
                submitBtn.click();
              } else if (targetForm && typeof targetForm.submit === 'function') {
                targetForm.submit();
              }

              setTimeout(function () {
                if (!window.__tpLinkFallbackSubmitted && targetForm && typeof targetForm.submit === 'function') {
                  window.__tpLinkFallbackSubmitted = true;
                  targetForm.submit();
                }
              }, 350);
            }, 250);
            return;
          }

          // 3. Authenticated main menu / frameset (rpSys.html) check
          if (
            href.indexOf('rpSys.html') !== -1 ||
            document.querySelector('frameset, frame') !== null ||
            document.querySelector('#mainFrame, #topFrame, #menu, .menu') !== null
          ) {
            window.__modemAutoActionDone = true;
            stopLoop();
            sendMsg({ type: 'step', step: 3, statusLine: '3. Yeniden başlatma sayfasına gidildi' });
            showStepBanner('3. Yeniden başlatma sayfasına yönlendiriliyor...');
            window.location.href = '/maintenance/tools_system.htm';
            return;
          }

          if (attempts >= maxAttempts) {
            stopLoop();
          }
        };

        checkAndRun();
        if (!window.__modemAutoActionDone) {
          window.__modemAutoTimer = setInterval(checkAndRun, 400);
        }
      } catch (e) {
        window.__modemAutoLoopActive = false;
        if (window.mobileApp && typeof window.mobileApp.postMessage === 'function') {
          window.mobileApp.postMessage({
            type: 'error',
            message: String(e && e.message ? e.message : e),
          });
        }
      }
    })();
  `;
}

function buildZteAutomationScript(username: string, password: string): string {
  const safeUser = JSON.stringify(username);
  const safePass = JSON.stringify(password);

  return `
    (function () {
      try {
        if (window.__modemAutoActionDone || window.__modemAutoLoopActive) {
          return;
        }
        window.__modemAutoLoopActive = true;

        var sendMsg = function (payload) {
          if (window.mobileApp && typeof window.mobileApp.postMessage === 'function') {
            window.mobileApp.postMessage(payload);
          }
        };
        ${buildOverlayHelperScript()}

        window.alert = function () {};
        window.confirm = function () { return true; };

        var maxAttempts = 25; // 25 * 400ms = 10 seconds max
        var attempts = 0;

        var stopLoop = function () {
          window.__modemAutoLoopActive = false;
          if (window.__modemAutoTimer) {
            clearInterval(window.__modemAutoTimer);
            window.__modemAutoTimer = null;
          }
        };

        var collectDocs = function () {
          var docs = [document];
          var frames = document.querySelectorAll('iframe, frame');
          for (var i = 0; i < frames.length; i++) {
            try {
              if (frames[i].contentDocument) docs.push(frames[i].contentDocument);
            } catch (_) {}
          }
          return docs;
        };

        var setInputValue = function (el, val) {
          if (!el) return;
          el.focus();
          el.value = val;
          el.dispatchEvent(new Event('input', { bubbles: true }));
          el.dispatchEvent(new Event('change', { bubbles: true }));
        };

        var findMatchingClickable = function (docs, pattern) {
          var selectors = 'a, button, input[type="button"], input[type="submit"], li, span, div';
          for (var d = 0; d < docs.length; d++) {
            var nodes = docs[d].querySelectorAll(selectors);
            for (var i = 0; i < nodes.length; i++) {
              var el = nodes[i];
              var text = (el.innerText || el.textContent || el.value || '').trim();
              if (text && text.length < 40 && pattern.test(text)) {
                return el;
              }
            }
          }
          return null;
        };

        var checkAndRun = function () {
          attempts++;
          if (window.__modemAutoActionDone) {
            stopLoop();
            return;
          }

          var docs = collectDocs();
          var userField = null;
          var passField = null;

          for (var d = 0; d < docs.length; d++) {
            if (!userField) {
              userField = docs[d].querySelector('#Frm_Username, input[name="Username"], input[id*="Username" i]');
            }
            if (!passField) {
              passField = docs[d].querySelector('#Frm_Password, input[name="Password"], input[id*="Password" i], input[type="password"]');
            }
          }

          // 1. Login screen check
          if (userField && passField && passField.offsetParent !== null && !window.__zteLoginSubmitted) {
            window.__zteLoginSubmitted = true;
            sendMsg({ type: 'step', step: 1, statusLine: '1. Giriş sayfası açıldı' });
            showStepBanner('1. Giriş sayfası açıldı -> 2. Şifre giriliyor...');

            setInputValue(userField, ${safeUser});
            setInputValue(passField, ${safePass});

            sendMsg({ type: 'step', step: 2, statusLine: '2. Şifre girildi' });
            showStepBanner('2. Şifre girildi -> Giriş yapılıyor...');

            setTimeout(function () {
              var loginBtn = null;
              for (var d2 = 0; d2 < docs.length; d2++) {
                loginBtn = docs[d2].querySelector('#LoginId, #Btn_Login, button[type="submit"], input[type="submit"]');
                if (loginBtn) break;
              }
              if (!loginBtn) {
                loginBtn = findMatchingClickable(docs, /^(Giriş|Giriş Yap|Login|Oturum Aç)$/i);
              }
              if (loginBtn && typeof loginBtn.click === 'function') {
                loginBtn.click();
              } else if (typeof window.doLogin === 'function') {
                window.doLogin();
              }
            }, 150);
            return;
          }

          // 2. Confirm dialog check after reboot trigger
          var confirmBtn = null;
          for (var d3 = 0; d3 < docs.length; d3++) {
            confirmBtn = docs[d3].querySelector('#confirmOK, #alert_ok, .confirmOK');
            if (confirmBtn && confirmBtn.offsetParent !== null) break;
            confirmBtn = null;
          }
          if (!confirmBtn) {
            confirmBtn = findMatchingClickable(docs, /^(Tamam|Evet|Onayla|OK|Confirm)$/i);
          }

          if (confirmBtn && confirmBtn.offsetParent !== null && window.__zteRebootTriggered && !window.__modemAutoActionDone) {
            window.__modemAutoActionDone = true;
            stopLoop();
            confirmBtn.click();
            showStepBanner('4. Komut onaylandı · WebView 3 sn içinde kapatılıyor...');
            sendMsg({ type: 'step', step: 4, statusLine: '4. Komut onaylandı', completed: true });
            return;
          }

          // 3. Reboot button check
          var restartBtn = null;
          for (var d4 = 0; d4 < docs.length; d4++) {
            restartBtn = docs[d4].querySelector('#Btn_restart, input[id*="restart" i], button[id*="restart" i], input[id*="reboot" i], button[id*="reboot" i]');
            if (restartBtn && restartBtn.offsetParent !== null) break;
            restartBtn = null;
          }

          if (restartBtn && !window.__zteRebootTriggered) {
            window.__zteRebootTriggered = true;
            sendMsg({ type: 'step', step: 3, statusLine: '3. Yeniden başlatma sayfasına gidildi' });
            showStepBanner('3. Yeniden başlatma sayfasına gidildi -> Onaylanıyor...');
            restartBtn.click();

            setTimeout(function () {
              if (!window.__modemAutoActionDone) {
                window.__modemAutoActionDone = true;
                stopLoop();
                showStepBanner('4. Komut onaylandı · WebView 3 sn içinde kapatılıyor...');
                sendMsg({ type: 'step', step: 4, statusLine: '4. Komut onaylandı', completed: true });
              }
            }, 1800);
            return;
          }

          // 4. Navigate to System Management > Reboot tab
          if (!window.__zteRebootTriggered) {
            var rebootMenu = null;
            for (var d5 = 0; d5 < docs.length; d5++) {
              rebootMenu = docs[d5].querySelector('#smReboot, #ssmReboot, #ssmRestart');
              if (rebootMenu && rebootMenu.offsetParent !== null) break;
              rebootMenu = null;
            }
            if (!rebootMenu) {
              rebootMenu = findMatchingClickable(docs, /^(Yeniden Başlat|Reboot|Restart|Cihazı Yeniden Başlat)$/i);
            }
            if (rebootMenu && !window.__zteRebootMenuClicked) {
              window.__zteRebootMenuClicked = true;
              sendMsg({ type: 'step', step: 3, statusLine: '3. Yeniden başlatma sayfasına gidildi' });
              showStepBanner('3. Yeniden başlatma sekmesi açılıyor...');
              rebootMenu.click();
              return;
            }

            var sysMgmtMenu = null;
            for (var d6 = 0; d6 < docs.length; d6++) {
              sysMgmtMenu = docs[d6].querySelector('#mmManager, #mgrAndDiag');
              if (sysMgmtMenu && sysMgmtMenu.offsetParent !== null) break;
              sysMgmtMenu = null;
            }
            if (!sysMgmtMenu) {
              sysMgmtMenu = findMatchingClickable(docs, /^(Sistem Yönetimi|Yönetim ve Tanı|Cihaz Yönetimi|System Management|Management & Diagnosis)$/i);
            }
            if (sysMgmtMenu && !window.__zteMenuExpanded) {
              window.__zteMenuExpanded = true;
              showStepBanner('Sistem Yönetimi menüsü açılıyor...');
              sysMgmtMenu.click();
              return;
            }
          }

          if (attempts >= maxAttempts) {
            stopLoop();
          }
        };

        checkAndRun();
        if (!window.__modemAutoActionDone) {
          window.__modemAutoTimer = setInterval(checkAndRun, 400);
        }
      } catch (e) {
        window.__modemAutoLoopActive = false;
        if (window.mobileApp && typeof window.mobileApp.postMessage === 'function') {
          window.mobileApp.postMessage({
            type: 'error',
            message: String(e && e.message ? e.message : e),
          });
        }
      }
    })();
  `;
}

function getAutomationScript(model: RouterModel, settings: RouterSettings): string {
  if (model === 'tplink_w8961n') {
    return buildTpLinkAutomationScript(settings.username.trim(), settings.password);
  }
  return buildZteAutomationScript(settings.username.trim(), settings.password);
}

/**
 * Registers all InAppBrowser listeners strictly BEFORE calling openWebView,
 * injects self-polling 400ms/10s scripts on browserPageLoaded, urlChangeEvent,
 * and as a 1.5s fallback timer after openWebView resolves.
 */
export async function startLiveWebViewAutomation(
  settings: RouterSettings,
  callbacks: LiveAutomationCallbacks
): Promise<LiveAutomationSession> {
  const host = normalizeRouterHost(settings.ipAddress);
  if (!host) {
    throw new Error('Modem IP adresi geçersiz. Lütfen ayarlardan IP adresini kontrol edin.');
  }

  if (!Capacitor.isNativePlatform()) {
    throw new Error(
      'Canlı WebView otomasyonu yalnızca Android cihazda (@capgo/inappbrowser) çalışır. Tarayıcı önizlemesinde güvenlik nedeniyle yerel modem sayfasına JS enjekte edilemez.'
    );
  }

  const baseUrl = `http://${host}`;
  const handles: PluginListenerHandle[] = [];
  let webviewId: string | undefined;
  let isCleanedUp = false;
  let highestStep: 0 | LiveStepNumber = 0;
  let fallbackTimerId: number | null = null;

  const cleanupListeners = async () => {
    if (fallbackTimerId !== null) {
      window.clearTimeout(fallbackTimerId);
      fallbackTimerId = null;
    }
    for (const handle of handles) {
      try {
        await handle.remove();
      } catch {
        // Ignore already removed listener
      }
    }
    handles.length = 0;
  };

  const injectCurrentScript = async () => {
    if (isCleanedUp) return;
    try {
      const code = getAutomationScript(settings.model, settings);
      await InAppBrowser.executeScript({
        ...(webviewId ? { id: webviewId } : {}),
        code,
      });
    } catch {
      // Page may still be transitioning
    }
  };

  // 1. Register all event listeners strictly BEFORE openWebView
  handles.push(
    await InAppBrowser.addListener('browserPageLoaded', () => {
      if (isCleanedUp) return;
      void injectCurrentScript();
    })
  );

  handles.push(
    await InAppBrowser.addListener('urlChangeEvent', (event) => {
      if (isCleanedUp) return;
      if (event.url) {
        callbacks.onUrlChange(event.url);
      }
      if (event.url && /progress\.htm/i.test(event.url)) {
        highestStep = 4;
        callbacks.onStep(4, '4. Komut onaylandı');
        callbacks.onCompleted();
        return;
      }
      window.setTimeout(() => {
        void injectCurrentScript();
      }, 200);
    })
  );

  handles.push(
    await InAppBrowser.addListener('messageFromWebview', (rawEvent) => {
      if (isCleanedUp) return;
      const eventObj = rawEvent as unknown as {
        detail?: Record<string, unknown>;
        type?: unknown;
        step?: unknown;
        statusLine?: unknown;
        completed?: unknown;
        message?: unknown;
      };
      const payload =
        eventObj.detail && typeof eventObj.detail === 'object' ? eventObj.detail : eventObj;

      if (payload.type === 'error' && payload.message) {
        callbacks.onError(String(payload.message));
        return;
      }
      if (payload.type === 'step' && typeof payload.step === 'number') {
        const stepNum = payload.step as LiveStepNumber;
        if (stepNum >= highestStep) {
          highestStep = stepNum;
          callbacks.onStep(
            stepNum,
            String(payload.statusLine || LIVE_AUTOMATION_STEPS[stepNum - 1]?.label || '')
          );
        }
        if (payload.completed || stepNum === 4) {
          callbacks.onCompleted();
        }
      }
    })
  );

  handles.push(
    await InAppBrowser.addListener('pageLoadError', () => {
      if (isCleanedUp) return;
      if (highestStep >= 4) {
        callbacks.onCompleted();
        return;
      }
      callbacks.onError(
        `${baseUrl} sayfası yüklenemedi. Telefonun modem Wi-Fi ağına bağlı olduğundan emin olun.`
      );
    })
  );

  handles.push(
    await InAppBrowser.addListener('closeEvent', () => {
      if (isCleanedUp) return;
      isCleanedUp = true;
      void cleanupListeners();
      callbacks.onClosed();
    })
  );

  callbacks.onUrlChange(baseUrl);
  callbacks.onStep(1, '1. Giriş sayfası açıldı');

  // 2. Open WebView after listeners are attached
  try {
    const opened = await InAppBrowser.openWebView({
      url: baseUrl,
      title: 'Modem Canlı İzleme',
      toolbarType: ToolBarType.COMPACT,
      visibleTitle: true,
      showReloadButton: true,
      activeNativeNavigationForWebview: true,
      disableGoBackOnNativeApplication: false,
      enabledSafeTopMargin: true,
      enabledSafeBottomMargin: true,
    });
    webviewId = opened.id;
  } catch (err) {
    isCleanedUp = true;
    await cleanupListeners();
    throw new Error(
      err instanceof Error ? err.message : 'Gömülü canlı tarayıcı başlatılamadı.'
    );
  }

  // 3. Fallback injection 1.5s after openWebView in case initial page load fired early
  fallbackTimerId = window.setTimeout(() => {
    void injectCurrentScript();
  }, 1500);

  return {
    close: async () => {
      if (isCleanedUp) return;
      isCleanedUp = true;
      await cleanupListeners();
      try {
        await InAppBrowser.close({ id: webviewId });
      } catch {
        // Ignore close errors
      }
    },
  };
}
