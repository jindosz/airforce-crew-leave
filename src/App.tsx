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
      <div className="flex min-h-screen items-center justify-center bg-slate-50 text-sm font-semibold text-slate-600">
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
    <div className="min-h-screen bg-slate-50 text-slate-900">
      <TopSummaryBar onOpenWarnings={handleOpenWarnings} />
      <PwaPromptBanner />

      <main className="mx-auto max-w-[1440px] px-3 py-3 sm:px-4 pb-nav-safe safe-x">
        {/* Desktop / iPad Landscape (>= 1024px) */}
        <div className="hidden lg:grid lg:grid-cols-12 lg:gap-4 lg:items-start">
          <div className="lg:col-span-8 space-y-3">
            <div className="flex items-center justify-between gap-2">
              <div className="inline-flex rounded-xl border border-slate-200 bg-white p-1">
                <button
                  type="button"
                  onClick={() => setDesktopView('month')}
                  className={`inline-flex min-h-9 items-center gap-1.5 rounded-lg px-3 text-xs font-bold ${
                    desktopView === 'month'
                      ? 'bg-blue-600 text-white'
                      : 'text-slate-700 hover:bg-slate-50'
                  }`}
                >
                  <CalendarDays className="h-4 w-4" aria-hidden="true" />
                  월간 달력
                </button>
                <button
                  type="button"
                  onClick={() => setDesktopView('full')}
                  className={`inline-flex min-h-9 items-center gap-1.5 rounded-lg px-3 text-xs font-bold ${
                    desktopView === 'full'
                      ? 'bg-blue-600 text-white'
                      : 'text-slate-700 hover:bg-slate-50'
                  }`}
                >
                  <Grid3X3 className="h-4 w-4" aria-hidden="true" />
                  전체 복무표
                </button>
              </div>
            </div>

            {desktopView === 'month' ? (
              <MonthCalendar onOpenTripModal={() => setTripModalOpen(true)} />
            ) : (
              <FullScheduleView
                onOpenImport={() => setImportModalOpen(true)}
                onJumpToMonth={handleJumpToMonth}
              />
            )}
          </div>

          <aside className="lg:col-span-4 lg:sticky lg:top-[104px] space-y-3">
            <div className="grid grid-cols-4 gap-1 rounded-xl border border-slate-200 bg-white p-1">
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
                    className={`relative flex min-h-10 items-center justify-center gap-1 rounded-lg text-xs font-bold transition-colors ${
                      active
                        ? 'bg-blue-600 text-white'
                        : 'text-slate-700 hover:bg-slate-50'
                    }`}
                  >
                    <Icon className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>{t.label}</span>
                    {t.badge ? (
                      <span
                        className={`ml-0.5 rounded-full px-1.5 text-[10px] font-extrabold ${
                          active
                            ? 'bg-white text-blue-700'
                            : validation.counts.error > 0
                              ? 'bg-red-600 text-white'
                              : 'bg-amber-500 text-white'
                        }`}
                      >
                        {t.badge}
                      </span>
                    ) : null}
                  </button>
                );
              })}
            </div>

            <div className="max-h-[calc(100vh-176px)] overflow-y-auto pr-0.5">
              {sideTab === 'edit' && (
                <div className="rounded-2xl border border-slate-200 bg-white p-4">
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
        <div className="lg:hidden">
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
        className="fixed bottom-0 inset-x-0 z-30 border-t border-slate-200 bg-white/95 backdrop-blur safe-bottom lg:hidden"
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
                className={`relative flex min-h-14 flex-col items-center justify-center gap-0.5 text-[11px] font-bold transition-colors ${
                  active ? 'text-blue-600' : 'text-slate-500'
                }`}
              >
                <div className="relative">
                  <Icon className="h-5 w-5" aria-hidden="true" />
                  {item.badge ? (
                    <span
                      className={`absolute -right-2.5 -top-1.5 min-w-4 rounded-full px-1 text-center text-[10px] font-extrabold text-white ${
                        validation.counts.error > 0 ? 'bg-red-600' : 'bg-amber-500'
                      }`}
                    >
                      {item.badge}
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
          className="fixed inset-0 z-40 flex items-end bg-slate-900/50 lg:hidden"
          onClick={() => setMobileEditorOpen(false)}
        >
          <div
            className="w-full max-h-[82vh] overflow-y-auto rounded-t-2xl bg-white p-4 safe-bottom"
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
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="corrupt-title"
        >
          <div className="w-full max-w-md rounded-2xl border border-red-200 bg-white p-5 space-y-4">
            <div className="flex items-center gap-2 text-red-700">
              <AlertTriangle className="h-6 w-6 shrink-0" aria-hidden="true" />
              <h2 id="corrupt-title" className="text-base font-extrabold">
                저장된 데이터가 손상되었습니다
              </h2>
            </div>
            <p className="text-xs text-slate-600">
              기존 데이터를 자동으로 덮어쓰지 않고 보존했습니다. 먼저 원본 데이터를 파일로 백업한 뒤 초기화해 주세요.
              <br />
              <span className="text-red-700 font-semibold">원인: {corruptedBackup.error}</span>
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
                className="flex min-h-11 items-center justify-center gap-2 rounded-xl border border-blue-200 bg-blue-50 text-sm font-bold text-blue-700"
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
        <div className="fixed bottom-20 lg:bottom-6 inset-x-0 z-50 flex justify-center px-4 pointer-events-none">
          <button
            type="button"
            onClick={clearToast}
            role="status"
            aria-live="polite"
            className="pointer-events-auto rounded-full bg-slate-900/92 px-4 py-2.5 text-xs font-bold text-white shadow-lg"
          >
            {toast}
          </button>
        </div>
      )}
    </div>
  );
}
