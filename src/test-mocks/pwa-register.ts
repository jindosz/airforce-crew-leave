export function useRegisterSW() {
  return {
    offlineReady: [false, () => {}] as [boolean, (v: boolean) => void],
    needRefresh: [false, () => {}] as [boolean, (v: boolean) => void],
    updateServiceWorker: async () => {},
  };
}
