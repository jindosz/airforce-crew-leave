import { useState } from 'react';
import { Download, RefreshCw, Smartphone, X } from 'lucide-react';
import { usePwaUpdate } from '../pwa/usePwaUpdate';

const INSTALL_DISMISS_KEY = 'airforce-crew-leave:install-tip-dismissed';

function isStandalone(): boolean {
  if (typeof window === 'undefined') return true;
  return (
    window.matchMedia?.('(display-mode: standalone)').matches ||
    (window.navigator as unknown as { standalone?: boolean }).standalone === true
  );
}

function getPlatformHint(): 'ios' | 'android' | null {
  if (typeof navigator === 'undefined') return null;
  const ua = navigator.userAgent.toLowerCase();
  if (/iphone|ipad|ipod/.test(ua) || (ua.includes('macintosh') && navigator.maxTouchPoints > 1)) {
    return 'ios';
  }
  if (/android/.test(ua)) return 'android';
  return null;
}

export function PwaPromptBanner() {
  const { offlineReady, needRefresh, dismissOfflineReady, dismissNeedRefresh, applyUpdate } =
    usePwaUpdate();
  const [dismissedInstall, setDismissedInstall] = useState(() => {
    try {
      return localStorage.getItem(INSTALL_DISMISS_KEY) === '1';
    } catch {
      return true;
    }
  });

  const platform = !isStandalone() && !dismissedInstall ? getPlatformHint() : null;

  const dismissInstallTip = () => {
    setDismissedInstall(true);
    try {
      localStorage.setItem(INSTALL_DISMISS_KEY, '1');
    } catch {
      // ignore
    }
  };

  if (!needRefresh && !offlineReady && !platform) return null;

  return (
    <div className="mx-auto max-w-[1440px] px-3 pt-2 sm:px-4 space-y-2">
      {needRefresh && (
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-blue-200 dark:border-blue-800 bg-blue-50 dark:bg-blue-950/60 px-3 py-2 text-xs text-blue-900 dark:text-blue-200">
          <span className="inline-flex items-center gap-1.5 font-semibold">
            <RefreshCw className="h-4 w-4 shrink-0 text-blue-600 dark:text-blue-400" aria-hidden="true" />
            새 버전이 준비되었습니다. 저장 후 업데이트하세요.
          </span>
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={() => void applyUpdate()}
              className="min-h-8 shrink-0 whitespace-nowrap rounded-lg bg-blue-600 px-3 font-bold text-white hover:bg-blue-700"
            >
              지금 업데이트
            </button>
            <button
              type="button"
              onClick={dismissNeedRefresh}
              aria-label="업데이트 알림 닫기"
              className="flex min-h-8 min-w-8 shrink-0 items-center justify-center rounded-lg border border-blue-200 dark:border-blue-700 text-blue-700 dark:text-blue-300"
            >
              <X className="h-3.5 w-3.5" aria-hidden="true" />
            </button>
          </div>
        </div>
      )}

      {offlineReady && !needRefresh && (
        <div className="flex items-center justify-between gap-2 rounded-xl border border-emerald-200 dark:border-emerald-800 bg-emerald-50 dark:bg-emerald-950/60 px-3 py-2 text-xs text-emerald-900 dark:text-emerald-200">
          <span className="inline-flex items-center gap-1.5 font-semibold">
            <Download className="h-4 w-4 shrink-0 text-emerald-600 dark:text-emerald-400" aria-hidden="true" />
            오프라인 사용 준비 완료! 인터넷이 끊겨도 조회·수정됩니다.
          </span>
          <button
            type="button"
            onClick={dismissOfflineReady}
            aria-label="닫기"
            className="flex min-h-8 min-w-8 shrink-0 items-center justify-center rounded-lg text-emerald-700 dark:text-emerald-300"
          >
            <X className="h-3.5 w-3.5" aria-hidden="true" />
          </button>
        </div>
      )}

      {platform && (
        <div className="flex items-center justify-between gap-2 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 px-3 py-2 text-xs text-slate-700 dark:text-slate-300">
          <span className="inline-flex items-center gap-1.5">
            <Smartphone className="h-4 w-4 shrink-0 text-blue-600 dark:text-blue-400" aria-hidden="true" />
            {platform === 'ios'
              ? '아이패드·아이폰 Safari 공유 버튼 → "홈 화면에 추가"하면 오프라인 앱처럼 안전하게 쓸 수 있습니다.'
              : '갤럭시 Chrome·삼성 인터넷 메뉴 → "홈 화면에 추가 / 앱 설치"로 오프라인 앱처럼 쓰세요.'}
          </span>
          <button
            type="button"
            onClick={dismissInstallTip}
            aria-label="설치 안내 닫기"
            className="flex min-h-8 min-w-8 shrink-0 items-center justify-center rounded-lg text-slate-500 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800"
          >
            <X className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>
      )}
    </div>
  );
}
