import { RouterSettings } from '../types/router';
import { rebootTpLinkW8961NRouter } from './tplinkRouterService';
import { RebootProgressCallback, rebootZteH298ARouter } from './zteRouterService';

export async function rebootSelectedRouter(
  settings: RouterSettings,
  onProgress: RebootProgressCallback
): Promise<void> {
  if (settings.model === 'tplink_w8961n') {
    await rebootTpLinkW8961NRouter(settings, onProgress);
    return;
  }

  await rebootZteH298ARouter(settings, onProgress);
}
