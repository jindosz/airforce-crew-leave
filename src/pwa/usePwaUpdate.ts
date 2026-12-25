import { useRegisterSW } from 'virtual:pwa-register/react';

export function usePwaUpdate() {
  const {
    offlineReady: [offlineReady, setOfflineReady],
    needRefresh: [needRefresh, setNeedRefresh],
    updateServiceWorker,
  } = useRegisterSW({
    onRegisterError(error) {
      console.error('SW registration failed:', error);
    },
  });

  return {
    offlineReady,
    needRefresh,
    dismissOfflineReady: () => setOfflineReady(false),
    dismissNeedRefresh: () => setNeedRefresh(false),
    applyUpdate: () => updateServiceWorker(true),
  };
}
