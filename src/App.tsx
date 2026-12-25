import { useEffect, useState } from 'react';
import {
  AlertTriangle,
  CalendarDays,
  Download,
  Grid3X3,
  Settings,
  Vault,
} from 'lucide-react';
import { downloadTextFile } from './storage/backup';
import { DayEditorContent, TripRecommendModal } from './components/DayEditorSheet';
import { FullScheduleView } from './components/FullScheduleView';
import { GrantVaultPanel } from './components/GrantVaultPanel';
import { MonthCalendar } from './components/MonthCalendar';
import { OnboardingModal } from './components/OnboardingModal';
import { PredyImportModal } from './components/PredyImportModal';
import { PwaPromptBanner } from './components/PwaPromptBanner';
import { SettingsPanel } from './components/SettingsPanel';
import { TopSummaryBar } from './components/TopSummaryBar';
import { WarningPanel } from './components/WarningPanel';
import { usePlannerStore } from './state/usePlannerStore';

type MobileTab = 'calendar' | 'full' | 'vault' | 'warnings' | 'settings';
type SideTab = 'edit' | 'vault' | 'warnings' | 'settings';

function formatBadgeCount(count: number): string {
  return count > 99 ? '99+' : String(count);
}

export default function App() {
  const {
    hydrated,
    needsOnboarding,
    corruptedBackup,
    validation,
    toast,
    clearToast,
    jumpToDate,
    setVisibleMonth,
    dismissOnboardingFlag,
    setDismissOnboardingFlag,
    dismissCorruptedAndReset,
  } = usePlannerStore();

  const [mobileTab, setMobileTab] = useState<MobileTab>('calendar');
  const [desktopView, setDesktopView] = useState<'month' | 'full'>('month');
  const [sideTab, setSideTab] = useState<SideTab>('edit');
  const [tripModalOpen, setTripModalOpen] = useState(false);
  const [importModalOpen, setImportModalOpen] = useState(false);
  const [mobileEditorOpen, setMobileEditorOpen] = useState(false);

  useEffect(() => {
    if (dismissOnboardingFlag) {
      setImportModalOpen(true);
      setDismissOnboardingFlag(false);
    }
  }, [dismissOnboardingFlag, setDismissOnboardingFlag]);

  if (!hydrated) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-slate-50 dark:bg-slate-950 text-sm font-semibold text-slate-600 dark:text-slate-300">
        불러오는 중...
      </div>
    );
  }

  const handleOpenWarnings = () => {
    setSideTab('warnings');
    setMobileTab('warnings');
  };

  const handleJump = (date: string) => {
    jumpToDate(date);
    setDesktopView('month');
    setMobileTab('calendar');
    setSideTab('edit');
  };

  const handleJumpToMonth = (ym: string) => {
    setVisibleMonth(ym);
    setDesktopView('month');
    setMobileTab('calendar');
  };

  const alertBadgeCount = validation.counts.error + validation.counts.warning;

  return (
    <div className="min-h-screen overflow-x-clip bg-slate-50 text-slate-900 dark:bg-slate-950 dark:text-slate-100">
      <TopSummaryBar onOpenWarnings={handleOpenWarnings} />
      <PwaPromptBanner />

      <main className="mx-auto max-w-[1440px] px-3 py-3 sm:px-4 pb-nav-safe safe-x">
        {/* Desktop / iPad Landscape (>= 1024px) */}
        <div className="hidden lg:grid lg:grid-cols-12 lg:gap-4 lg:items-start">
          <div className="min-w-0 lg:col-span-8 space-y-3">
            <div className="flex items-center justify-between gap-2">
              <div className="inline-flex rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-1">
                <button
                  type="button"
                  onClick={() => setDesktopView('month')}
                  className={`inline-flex min-h-9 shrink-0 whitespace-nowrap items-center gap-1.5 rounded-lg px-3 text-xs font-bold transition-colors ${
                    desktopView === 'month'
                      ? 'bg-blue-600 text-white'
                      : 'text-slate-700 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800'
                  }`}
                >
                  <CalendarDays className="h-4 w-4 shrink-0" aria-hidden="true" />
                  월간 달력
                </button>
                <button
                  type="button"
                  onClick={() => setDesktopView('full')}
                  className={`inline-flex min-h-9 shrink-0 whitespace-nowrap items-center gap-1.5 rounded-lg px-3 text-xs font-bold transition-colors ${
                    desktopView === 'full'
                      ? 'bg-blue-600 text-white'
                      : 'text-slate-700 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800'
                  }`}
                >
                  <Grid3X3 className="h-4 w-4 shrink-0" aria-hidden="true" />
                  전체 복무표
                </button>
              </div>
            </div>

            <div key={desktopView} className="animate-panel-in">
              {desktopView === 'month' ? (
                <MonthCalendar onOpenTripModal={() => setTripModalOpen(true)} />
              ) : (
                <FullScheduleView
                  onOpenImport={() => setImportModalOpen(true)}
                  onJumpToMonth={handleJumpToMonth}
                />
              )}
            </div>
          </div>

          <aside className="min-w-0 lg:col-span-4 space-y-3">
            <div className="grid grid-cols-4 gap-1 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-1">
              {[
                { id: 'edit' as const, label: '편집', icon: CalendarDays },
                { id: 'vault' as const, label: '휴가함', icon: Vault },
                { id: 'warnings' as const, label: '경고', icon: AlertTriangle, badge: alertBadgeCount },
                { id: 'settings' as const, label: '설정', icon: Settings },
              ].map((t) => {
                const Icon = t.icon;
                const active = sideTab === t.id;
                return (
                  <button
                    key={t.id}
                    type="button"
                    onClick={() => setSideTab(t.id)}
                    className={`relative flex min-h-12 flex-col items-center justify-center gap-0.5 rounded-lg px-1 py-1.5 text-[11px] font-bold whitespace-nowrap transition-all active:scale-95 ${
                      active
                        ? 'bg-blue-600 text-white'
                        : 'text-slate-700 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800'
                    }`}
                  >
                    <div className="relative">
                      <Icon className="h-4 w-4" aria-hidden="true" />
                      {t.badge ? (
                        <span
                          className={`absolute -right-3 -top-1.5 min-w-4 rounded-full px-1 text-center text-[10px] leading-tight font-extrabold ${
                            active
                              ? 'bg-white text-blue-700'
                              : validation.counts.error > 0
                                ? 'bg-red-600 text-white'
                                : 'bg-amber-500 text-white'
                          }`}
                        >
                          {formatBadgeCount(t.badge)}
                        </span>
                      ) : null}
                    </div>
                    <span>{t.label}</span>
                  </button>
                );
              })}
            </div>

            <div key={sideTab} className="w-full min-w-0 animate-panel-in">
              {sideTab === 'edit' && (
                <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4">
                  <DayEditorContent />
                </div>
              )}
              {sideTab === 'vault' && <GrantVaultPanel onJumpToDate={handleJump} />}
              {sideTab === 'warnings' && <WarningPanel onJumpToDate={handleJump} />}
              {sideTab === 'settings' && (
                <SettingsPanel onOpenImport={() => setImportModalOpen(true)} />
              )}
            </div>
          </aside>
        </div>

        {/* Tablet Portrait / Galaxy / iPhone (< 1024px) */}
        <div key={mobileTab} className="lg:hidden animate-panel-in">
          {mobileTab === 'calendar' && (
            <MonthCalendar
              onOpenTripModal={() => setTripModalOpen(true)}
              onSelectDateMobile={() => setMobileEditorOpen(true)}
            />
          )}
          {mobileTab === 'full' && (
            <FullScheduleView
              onOpenImport={() => setImportModalOpen(true)}
              onJumpToMonth={handleJumpToMonth}
            />
          )}
          {mobileTab === 'vault' && <GrantVaultPanel onJumpToDate={handleJump} />}
          {mobileTab === 'warnings' && <WarningPanel onJumpToDate={handleJump} />}
          {mobileTab === 'settings' && (
            <SettingsPanel onOpenImport={() => setImportModalOpen(true)} />
          )}
        </div>
      </main>

      {/* Bottom 5-tab navigation for iPad Portrait & Phone */}
      <nav
        aria-label="주요 메뉴"
        className="fixed bottom-0 inset-x-0 z-30 border-t border-slate-200 dark:border-slate-800 bg-white/95 dark:bg-slate-900/95 backdrop-blur safe-bottom-nav lg:hidden"
      >
        <div className="grid grid-cols-5">
          {[
            { id: 'calendar' as const, label: '달력', icon: CalendarDays },
            { id: 'full' as const, label: '전체표', icon: Grid3X3 },
            { id: 'vault' as const, label: '휴가함', icon: Vault },
            { id: 'warnings' as const, label: '경고', icon: AlertTriangle, badge: alertBadgeCount },
            { id: 'settings' as const, label: '설정', icon: Settings },
          ].map((item) => {
            const Icon = item.icon;
            const active = mobileTab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => setMobileTab(item.id)}
                className={`relative flex min-h-14 flex-col items-center justify-center gap-0.5 text-[11px] font-bold whitespace-nowrap transition-all active:scale-95 ${
                  active
                    ? 'text-blue-600 dark:text-blue-400'
                    : 'text-slate-500 dark:text-slate-400'
                }`}
              >
                <div className="relative">
                  <Icon className="h-5 w-5" aria-hidden="true" />
                  {item.badge ? (
                    <span
                      className={`absolute -right-3 -top-1.5 min-w-4 rounded-full px-1 text-center text-[10px] leading-tight font-extrabold text-white ${
                        validation.counts.error > 0 ? 'bg-red-600' : 'bg-amber-500'
                      }`}
                    >
                      {formatBadgeCount(item.badge)}
                    </span>
                  ) : null}
                </div>
                <span>{item.label}</span>
              </button>
            );
          })}
        </div>
      </nav>

      {/* Mobile Day Editor Bottom Sheet */}
      {mobileEditorOpen && (
        <div
          className="fixed inset-0 z-40 flex items-end bg-slate-900/50 dark:bg-black/70 lg:hidden animate-backdrop-in"
          onClick={() => setMobileEditorOpen(false)}
        >
          <div
            className="w-full max-h-[82vh] overflow-y-auto rounded-t-2xl bg-white dark:bg-slate-900 p-4 border-t border-slate-200 dark:border-slate-800 safe-bottom animate-sheet-up"
            onClick={(e) => e.stopPropagation()}
            role="dialog"
            aria-modal="true"
            aria-label="일자 휴가 편집"
          >
            <DayEditorContent onClose={() => setMobileEditorOpen(false)} compact />
          </div>
        </div>
      )}

      {/* Corrupted Storage Recovery Dialog (prevents silently overwriting damaged data) */}
      {corruptedBackup && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 dark:bg-black/75 p-4 animate-backdrop-in"
          role="dialog"
          aria-modal="true"
          aria-labelledby="corrupt-title"
        >
          <div className="w-full max-w-md rounded-2xl border border-red-200 dark:border-red-900 bg-white dark:bg-slate-900 p-5 space-y-4 animate-modal-in">
            <div className="flex items-center gap-2 text-red-700 dark:text-red-400">
              <AlertTriangle className="h-6 w-6 shrink-0" aria-hidden="true" />
              <h2 id="corrupt-title" className="text-base font-extrabold">
                저장된 데이터가 손상되었습니다
              </h2>
            </div>
            <p className="text-xs text-slate-600 dark:text-slate-300">
              기존 데이터를 자동으로 덮어쓰지 않고 보존했습니다. 먼저 원본 데이터를 파일로 백업한 뒤 초기화해 주세요.
              <br />
              <span className="text-red-700 dark:text-red-400 font-semibold">원인: {corruptedBackup.error}</span>
            </p>
            <div className="flex flex-col gap-2">
              <button
                type="button"
                onClick={() =>
                  downloadTextFile(
                    corruptedBackup.rawText,
                    'airforce-crew-leave-corrupted-raw.json',
                    'application/json;charset=utf-8',
                  )
                }
                className="flex min-h-11 items-center justify-center gap-2 rounded-xl border border-blue-200 dark:border-blue-800 bg-blue-50 dark:bg-blue-950/60 text-sm font-bold text-blue-700 dark:text-blue-300"
              >
                <Download className="h-4 w-4" aria-hidden="true" />
                원본 손상 데이터 다운로드
              </button>
              <button
                type="button"
                onClick={() => void dismissCorruptedAndReset()}
                className="min-h-11 rounded-xl bg-red-600 text-sm font-bold text-white hover:bg-red-700"
              >
                초기화 후 새로 시작
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Modals */}
      {needsOnboarding && !corruptedBackup && (
        <OnboardingModal onRequestImport={() => setImportModalOpen(true)} />
      )}
      <TripRecommendModal open={tripModalOpen} onClose={() => setTripModalOpen(false)} />
      <PredyImportModal
        open={importModalOpen}
        onClose={() => setImportModalOpen(false)}
        onImported={() => {
          setSideTab('warnings');
          setMobileTab('warnings');
        }}
      />

      {/* Toast notification */}
      {toast && (
        <div className="fixed bottom-[calc(4.75rem+env(safe-area-inset-bottom,0px))] lg:bottom-6 inset-x-0 z-50 flex justify-center px-4 pointer-events-none">
          <button
            key={toast}
            type="button"
            onClick={clearToast}
            role="status"
            aria-live="polite"
            className="pointer-events-auto rounded-full bg-slate-900/95 dark:bg-slate-100 px-4 py-2.5 text-xs font-bold text-white dark:text-slate-900 shadow-lg animate-toast-in"
          >
            {toast}
          </button>
        </div>
      )}
    </div>
  );
}
