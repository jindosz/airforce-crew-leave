import 'fake-indexeddb/auto';
import { beforeEach, describe, expect, it } from 'vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import App from './App';
import { clearAllStoredState } from './storage/backup';
import { PlannerProvider } from './state/usePlannerStore';
import { ThemeProvider } from './state/useTheme';

function renderApp() {
  return render(
    <ThemeProvider>
      <PlannerProvider>
        <App />
      </PlannerProvider>
    </ThemeProvider>,
  );
}

describe('AirForce Crew Leave App integration', () => {
  beforeEach(async () => {
    localStorage.clear();
    document.documentElement.classList.remove('dark');
    await clearAllStoredState();
  });

  it('completes onboarding, adds mileage with ordinal & step-6 badge, and adds custom grant with expiry', async () => {
    renderApp();

    const startBtn = await screen.findByRole('button', { name: /바로 시작하기/ });
    const nameInput = screen.getByLabelText(/이름/);
    fireEvent.change(nameInput, { target: { value: '김공군' } });
    fireEvent.click(startBtn);

    await waitFor(() => {
      expect(screen.queryByRole('dialog', { name: /공군 크루제 휴가 계획/ })).not.toBeInTheDocument();
    });
    expect(screen.getAllByText('김공군').length).toBeGreaterThan(0);

    // Switch to 휴가함 (desktop side tab button)
    const vaultButtons = screen.getAllByRole('button', { name: /휴가함/ });
    fireEvent.click(vaultButtons[0]);

    // Add PFC step-3 mileage and PFC step-6 mileage (878기: PFC 2026-07-01..2026-12-31)
    const milDateInput = await screen.findByLabelText(/변환일자/);
    fireEvent.change(milDateInput, { target: { value: '2026-09-15' } });
    fireEvent.click(screen.getByRole('button', { name: /마일리지 변환 기록 추가/ }));

    fireEvent.change(milDateInput, { target: { value: '2026-12-20' } });
    fireEvent.click(screen.getByRole('button', { name: /마일리지 변환 기록 추가/ }));

    expect(await screen.findByText('일병 1번째 마일리지')).toBeInTheDocument();
    expect(screen.getByText('일병 2번째 마일리지')).toBeInTheDocument();
    expect(screen.getByText('6호봉 예외')).toBeInTheDocument();

    // Add custom grant with expiry
    fireEvent.click(screen.getByRole('button', { name: /기타 추가/ }));
    fireEvent.change(screen.getByLabelText(/휴가명/), { target: { value: '특급전사 포상' } });
    fireEvent.change(screen.getByLabelText(/만료 기한/), { target: { value: '2026-10-01' } });
    fireEvent.click(screen.getByRole('button', { name: /휴가 추가하기/ }));

    expect(await screen.findByText('특급전사 포상')).toBeInTheDocument();

    // Undo removes ONLY the last mutation (특급전사 포상), keeping mileages intact
    fireEvent.click(screen.getByRole('button', { name: /실행취소/ }));
    await waitFor(() => {
      expect(screen.queryByText('특급전사 포상')).not.toBeInTheDocument();
    });
    fireEvent.click(screen.getByRole('button', { name: /마일리지/ }));
    expect(screen.getByText('일병 1번째 마일리지')).toBeInTheDocument();
    expect(screen.getByText('일병 2번째 마일리지')).toBeInTheDocument();
  });

  it('restores preset dates in onboarding when toggling manual -> preset', async () => {
    renderApp();

    const manualBtn = await screen.findByRole('button', { name: '입대일 직접 입력' });
    fireEvent.click(manualBtn);
    const enlistInput = screen.getByLabelText('입대일') as HTMLInputElement;
    fireEvent.change(enlistInput, { target: { value: '2025-01-01' } });
    expect(enlistInput.value).toBe('2025-01-01');

    fireEvent.click(screen.getByRole('button', { name: /기수 선택/ }));
    expect(screen.getByText(/입대 2026-04-20/)).toBeInTheDocument();
  });

  it('shows validation error in SettingsPanel when enlistment date is cleared without crashing', async () => {
    renderApp();

    fireEvent.click(await screen.findByRole('button', { name: /바로 시작하기/ }));
    await waitFor(() => {
      expect(screen.queryByRole('dialog', { name: /공군 크루제 휴가 계획/ })).not.toBeInTheDocument();
    });

    fireEvent.click(screen.getAllByRole('button', { name: /설정/ })[0]);
    const enlistInput = screen.getByLabelText('입대일');
    fireEvent.change(enlistInput, { target: { value: '' } });
    fireEvent.click(screen.getByRole('button', { name: '프로필 저장' }));

    expect(await screen.findByRole('alert')).toHaveTextContent(/입대일/);
  });

  it('shows corrupted storage recovery dialog instead of silently overwriting data', async () => {
    localStorage.setItem('airforce-crew-leave:mirror:v1', '{"profile":{"enlistmentDate":""}}');
    renderApp();

    expect(await screen.findByText('저장된 데이터가 손상되었습니다')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /바로 시작하기/ })).not.toBeInTheDocument();
  });

  it('toggles dark mode from header and Settings 3-way selector and persists to localStorage', async () => {
    renderApp();
    fireEvent.click(await screen.findByRole('button', { name: /바로 시작하기/ }));
    await waitFor(() => {
      expect(screen.queryByRole('dialog', { name: /공군 크루제 휴가 계획/ })).not.toBeInTheDocument();
    });

    const toggleBtn = screen.getByRole('button', { name: /다크 모드로 전환/ });
    fireEvent.click(toggleBtn);
    expect(document.documentElement.classList.contains('dark')).toBe(true);
    expect(localStorage.getItem('airforce-crew-leave:theme')).toBe('dark');

    fireEvent.click(screen.getAllByRole('button', { name: /설정/ })[0]);
    fireEvent.click(screen.getByRole('button', { name: '라이트' }));
    expect(document.documentElement.classList.contains('dark')).toBe(false);
    expect(localStorage.getItem('airforce-crew-leave:theme')).toBe('light');

    fireEvent.click(screen.getByRole('button', { name: '다크' }));
    expect(document.documentElement.classList.contains('dark')).toBe(true);
  });

  it('enforces weekend/holiday rules for visit_outing and plain weekday outing', async () => {
    renderApp();
    fireEvent.click(await screen.findByRole('button', { name: /바로 시작하기/ }));
    await waitFor(() => {
      expect(screen.queryByRole('dialog', { name: /공군 크루제 휴가 계획/ })).not.toBeInTheDocument();
    });

    // Jump to 2026년 7월 (제헌절 Fri 2026-07-17 is holiday, 2026-07-16 is Thu)
    fireEvent.click(screen.getAllByRole('button', { name: '7월' })[0]);
    expect(screen.getAllByRole('heading', { name: '2026년 7월' }).length).toBeGreaterThan(0);

    // Activate visit outing brush (878기 default start month 2026-06 => 면회외출 1차 (6~8월))
    fireEvent.click(screen.getAllByRole('button', { name: '면회외출 1차 (6~8월)' })[0]);

    // Ordinary Thursday should be rejected
    fireEvent.click(screen.getAllByRole('button', { name: /^2026-07-16/ })[0]);
    expect(await screen.findByRole('status')).toHaveTextContent(/주말·공휴일/);

    // Holiday Friday (제헌절) should succeed
    fireEvent.click(screen.getAllByRole('button', { name: /^2026-07-17 제헌절/ })[0]);
    expect(await screen.findByRole('status')).toHaveTextContent(/면회외출 1차/);

    // Plain weekday outing brush should reject Saturday (2026-07-18)
    fireEvent.click(screen.getAllByRole('button', { name: '외출(평일)' })[0]);
    fireEvent.click(screen.getAllByRole('button', { name: /^2026-07-18/ })[0]);
    expect(await screen.findByRole('status')).toHaveTextContent(/평일에만/);
  });

  it('navigates months on horizontal swipe and suppresses accidental day tap while brushing', async () => {
    renderApp();
    fireEvent.click(await screen.findByRole('button', { name: /바로 시작하기/ }));
    await waitFor(() => {
      expect(screen.queryByRole('dialog', { name: /공군 크루제 휴가 계획/ })).not.toBeInTheDocument();
    });

    fireEvent.click(screen.getAllByRole('button', { name: '7월' })[0]);
    expect(screen.getAllByRole('heading', { name: '2026년 7월' }).length).toBeGreaterThan(0);

    // Turn on a brush so a stray tap would leave a toast / edit
    fireEvent.click(screen.getAllByRole('button', { name: 'OFF' })[0]);

    const grid = screen.getAllByTestId('calendar-grid')[0];
    const dayBtn = screen.getAllByRole('button', { name: /^2026-07-15/ })[0];

    // Swipe left (dx = -100) -> next month (2026년 8월)
    fireEvent.pointerDown(grid, { pointerId: 1, isPrimary: true, pointerType: 'touch', clientX: 220, clientY: 300 });
    fireEvent.pointerMove(grid, { pointerId: 1, isPrimary: true, pointerType: 'touch', clientX: 120, clientY: 305 });
    fireEvent.pointerUp(grid, { pointerId: 1, isPrimary: true, pointerType: 'touch', clientX: 120, clientY: 305 });
    fireEvent.click(dayBtn);

    await waitFor(() => {
      expect(screen.getAllByRole('heading', { name: '2026년 8월' }).length).toBeGreaterThan(0);
    });
    expect(screen.queryByRole('status')).not.toHaveTextContent(/2026-07-15/);
    expect(screen.getAllByTestId('calendar-month-panel')[0]).toHaveClass('animate-slide-next');
    expect(grid.style.transform).toBe('');

    // Swipe right (dx = +100) -> previous month (2026년 7월)
    fireEvent.pointerDown(grid, { pointerId: 2, isPrimary: true, pointerType: 'touch', clientX: 120, clientY: 300 });
    fireEvent.pointerMove(grid, { pointerId: 2, isPrimary: true, pointerType: 'touch', clientX: 220, clientY: 305 });
    fireEvent.pointerUp(grid, { pointerId: 2, isPrimary: true, pointerType: 'touch', clientX: 220, clientY: 305 });

    await waitFor(() => {
      expect(screen.getAllByRole('heading', { name: '2026년 7월' }).length).toBeGreaterThan(0);
    });
    expect(screen.getAllByTestId('calendar-month-panel')[0]).toHaveClass('animate-slide-prev');

    // Vertical drag does NOT change month or shift grid horizontally
    fireEvent.pointerDown(grid, { pointerId: 4, isPrimary: true, pointerType: 'touch', clientX: 180, clientY: 300 });
    fireEvent.pointerMove(grid, { pointerId: 4, isPrimary: true, pointerType: 'touch', clientX: 188, clientY: 210 });
    expect(grid.style.transform).toBe('');
    fireEvent.pointerUp(grid, { pointerId: 4, isPrimary: true, pointerType: 'touch', clientX: 188, clientY: 210 });
    expect(screen.getAllByRole('heading', { name: '2026년 7월' }).length).toBeGreaterThan(0);

    // Ensure 2026-07-15 was NOT painted during swipe-left
    expect(screen.getAllByRole('button', { name: /^2026-07-15/ })[0].getAttribute('aria-label')).not.toContain('근무 OFF');

    // A normal tap still paints the date
    fireEvent.pointerDown(grid, { pointerId: 3, isPrimary: true, pointerType: 'touch', clientX: 180, clientY: 300 });
    fireEvent.pointerUp(grid, { pointerId: 3, isPrimary: true, pointerType: 'touch', clientX: 182, clientY: 301 });
    fireEvent.click(screen.getAllByRole('button', { name: /^2026-07-15/ })[0]);
    expect(await screen.findByRole('status')).toHaveTextContent(/2026-07-15 · OFF/);
  });

  it('filters DayEditor grant list by selected category and supports inline quick-add + link', async () => {
    renderApp();
    fireEvent.click(await screen.findByRole('button', { name: /바로 시작하기/ }));
    await waitFor(() => {
      expect(screen.queryByRole('dialog', { name: /공군 크루제 휴가 계획/ })).not.toBeInTheDocument();
    });

    // Jump to 2026년 7월 and select ordinary Thursday 2026-07-16
    fireEvent.click(screen.getAllByRole('button', { name: '7월' })[0]);
    fireEvent.click(screen.getAllByRole('button', { name: /^2026-07-16/ })[0]);

    // Click 위로 휴가 -> IMMEDIATELY applies 6월 크루위로 and shows 위로 휴가 목록 (performance hidden)
    fireEvent.click(screen.getByRole('button', { name: '위로 휴가' }));
    expect(await screen.findByText('위로 휴가 목록 (크루위로 · 기타)')).toBeInTheDocument();
    expect(await screen.findByRole('button', { name: /6월 크루위로.*7\/1 출영 ~ 8\/31.*연결됨/ })).toBeInTheDocument();
    expect(screen.getAllByRole('button', { name: /^2026-07-16/ })[0].getAttribute('aria-label')).toContain('위로 휴가');
    expect(screen.queryByRole('button', { name: /성과제 1차.*3일 배치/ })).not.toBeInTheDocument();

    // Regression: 12-button grid ("종류 선택") stays ABOVE the current-entry card ("[삭제]") to avoid layout shift
    const gridHeading = screen.getByText(/종류 선택/);
    const deleteBtn = screen.getByRole('button', { name: '삭제' });
    expect(gridHeading.compareDocumentPosition(deleteBtn) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();

    // Open inline quick-add, create "대대장 위로" (2일), verify it is added and linked to 2026-07-16
    fireEvent.click(screen.getByRole('button', { name: '추가' }));
    fireEvent.change(screen.getByLabelText(/새 위로 휴가 이름/), { target: { value: '대대장 위로' } });
    fireEvent.change(screen.getByLabelText('일수'), { target: { value: '2' } });
    fireEvent.click(screen.getByRole('button', { name: '추가 및 이 날짜에 연결' }));
    expect(await screen.findByRole('button', { name: /대대장 위로.*연결됨/ })).toBeInTheDocument();

    // Click 면회외출 on weekday -> shows weekday guidance
    fireEvent.click(screen.getByRole('button', { name: '면회외출' }));
    expect(await screen.findByText('면회외출 목록 (주말·공휴일)')).toBeInTheDocument();
    expect(screen.getByText(/면회외출은 주말·공휴일에만 연결할 수 있습니다/)).toBeInTheDocument();

    // Click 포상 휴가 -> shows 포상 휴가 목록 with mileage/custom quick-add toggle
    fireEvent.click(screen.getByRole('button', { name: '포상 휴가' }));
    expect(await screen.findByText('포상 휴가 목록 (마일리지 · 기타)')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: '추가' }));
    expect(screen.getByRole('button', { name: '마일리지 (1일)' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: '기타 포상' })).toBeInTheDocument();

    // Regression: re-clicking 청원 휴가 after switching to 전체 보기 preserves existing custom grant link
    fireEvent.click(screen.getByRole('button', { name: '청원 휴가' }));
    fireEvent.click(screen.getByRole('button', { name: '추가' }));
    fireEvent.change(screen.getByLabelText(/새 청원 휴가 이름/), { target: { value: '개인 청원' } });
    fireEvent.click(screen.getByRole('button', { name: '추가 및 이 날짜에 연결' }));
    expect(await screen.findByRole('button', { name: /개인 청원.*연결됨/ })).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: '전체 보기' }));
    fireEvent.click(screen.getByRole('button', { name: '청원 휴가' }));
    expect(screen.getByRole('button', { name: /개인 청원.*연결됨/ })).toBeInTheDocument();

    // Regression: leave on 2026-06-29..06-30 makes 2026-07-01 ineligible for 6월 크루위로 (block start < 7/1)
    fireEvent.click(screen.getAllByRole('button', { name: '6월' })[0]);
    fireEvent.click(screen.getAllByRole('button', { name: /^2026-06-29/ })[0]);
    const officialEditorBtn = () =>
      screen.getAllByRole('button', { name: '공가' }).find((el) => el.hasAttribute('aria-pressed'))!;
    fireEvent.click(officialEditorBtn());
    fireEvent.click(screen.getAllByRole('button', { name: /^2026-06-30/ })[0]);
    fireEvent.click(officialEditorBtn());
    fireEvent.click(screen.getAllByRole('button', { name: '7월' })[0]);
    fireEvent.click(screen.getAllByRole('button', { name: /^2026-07-01/ })[0]);
    fireEvent.click(screen.getByRole('button', { name: '위로 휴가' }));
    const juneCrewButtons = screen.getAllByRole('button', { name: /6월 크루위로.*7\/1 출영 ~ 8\/31/ });
    expect(juneCrewButtons[0].textContent).not.toContain('가능');
  });

  it('keeps 외출(평일) selected on holidays instead of silently switching to 면회외출', async () => {
    renderApp();
    fireEvent.click(await screen.findByRole('button', { name: /바로 시작하기/ }));
    await waitFor(() => {
      expect(screen.queryByRole('dialog', { name: /공군 크루제 휴가 계획/ })).not.toBeInTheDocument();
    });

    // Select 제헌절 (2026-07-17, holiday Friday)
    fireEvent.click(screen.getAllByRole('button', { name: '7월' })[0]);
    fireEvent.click(screen.getAllByRole('button', { name: /^2026-07-17 제헌절/ })[0]);

    const outingEditorBtn = screen
      .getAllByRole('button', { name: '외출(평일)' })
      .find((el) => el.hasAttribute('aria-pressed'))!;
    fireEvent.click(outingEditorBtn);

    // Must stay focused on 일반 외출 안내 (평일 전용), NOT silently jump to 면회외출
    expect(await screen.findByText('일반 외출 안내 (평일 전용)')).toBeInTheDocument();
    expect(screen.queryByText('면회외출 목록 (주말·공휴일)')).not.toBeInTheDocument();
    expect(screen.getByText(/공휴일\(제헌절\)/)).toBeInTheDocument();

    // Explicit button switches to 면회외출 목록
    fireEvent.click(screen.getByRole('button', { name: '면회외출 목록 보기' }));
    expect(await screen.findByText('면회외출 목록 (주말·공휴일)')).toBeInTheDocument();
  });

  it('applies 면회외출 and 성과제 in one tap, protects occupied neighbors, deletes/undoes full triple, and toggles 성과제 brush off', async () => {
    renderApp();
    fireEvent.click(await screen.findByRole('button', { name: /바로 시작하기/ }));
    await waitFor(() => {
      expect(screen.queryByRole('dialog', { name: /공군 크루제 휴가 계획/ })).not.toBeInTheDocument();
    });

    const getEditorBtn = (label: string) =>
      screen.getAllByRole('button', { name: label }).find((el) => el.hasAttribute('aria-pressed'))!;

    // 1. 면회외출 1-tap apply on holiday (2026-07-17 제헌절)
    fireEvent.click(screen.getAllByRole('button', { name: '7월' })[0]);
    fireEvent.click(screen.getAllByRole('button', { name: /^2026-07-17 제헌절/ })[0]);
    fireEvent.click(getEditorBtn('면회외출'));
    expect(await screen.findByRole('button', { name: /면회외출 1차.*연결됨/ })).toBeInTheDocument();
    expect(screen.getAllByRole('button', { name: /^2026-07-17/ })[0].getAttribute('aria-label')).toContain('면회외출');

    // 면회외출 on weekday (2026-07-16) must NOT overwrite existing 공가
    fireEvent.click(screen.getAllByRole('button', { name: /^2026-07-16/ })[0]);
    fireEvent.click(getEditorBtn('공가'));
    expect(screen.getAllByRole('button', { name: /^2026-07-16/ })[0].getAttribute('aria-label')).toContain('공가');
    fireEvent.click(getEditorBtn('면회외출'));
    expect(await screen.findByRole('status')).toHaveTextContent(/주말·공휴일/);
    expect(screen.getAllByRole('button', { name: /^2026-07-16/ })[0].getAttribute('aria-label')).toContain('공가');

    // 2. 성과제 1-tap apply on empty 3-day span (2026-07-13..15)
    fireEvent.click(screen.getAllByRole('button', { name: /^2026-07-13/ })[0]);
    fireEvent.click(getEditorBtn('성과제'));
    expect(await screen.findByRole('button', { name: /성과제 1차.*연결됨/ })).toBeInTheDocument();
    for (const d of ['2026-07-13', '2026-07-14', '2026-07-15']) {
      expect(screen.getAllByRole('button', { name: new RegExp(`^${d}`) })[0].getAttribute('aria-label')).toContain('성과제');
    }

    // [삭제] removes all 3 days in 1 undoable action
    fireEvent.click(screen.getByRole('button', { name: '삭제' }));
    for (const d of ['2026-07-13', '2026-07-14', '2026-07-15']) {
      expect(screen.getAllByRole('button', { name: new RegExp(`^${d}`) })[0].getAttribute('aria-label')).not.toContain('성과제');
    }
    fireEvent.click(screen.getByRole('button', { name: /실행취소/ }));
    for (const d of ['2026-07-13', '2026-07-14', '2026-07-15']) {
      expect(screen.getAllByRole('button', { name: new RegExp(`^${d}`) })[0].getAttribute('aria-label')).toContain('성과제');
    }

    // Replacing 성과제 on 2026-07-13 with 일병 연가 clears 7/14 & 7/15 in 1 undoable step (no orphaned 2-day split)
    fireEvent.click(getEditorBtn('일병 연가'));
    expect(screen.getAllByRole('button', { name: /^2026-07-13/ })[0].getAttribute('aria-label')).toContain('일병 연가');
    expect(screen.getAllByRole('button', { name: /^2026-07-14/ })[0].getAttribute('aria-label')).not.toContain('성과제');
    expect(screen.getAllByRole('button', { name: /^2026-07-15/ })[0].getAttribute('aria-label')).not.toContain('성과제');
    fireEvent.click(screen.getByRole('button', { name: /실행취소/ }));
    for (const d of ['2026-07-13', '2026-07-14', '2026-07-15']) {
      expect(screen.getAllByRole('button', { name: new RegExp(`^${d}`) })[0].getAttribute('aria-label')).toContain('성과제');
    }

    // Remove triple again, occupy 2026-07-14 with 공가, verify tapping 성과제 on 2026-07-13 skips auto-apply
    fireEvent.click(screen.getByRole('button', { name: '삭제' }));
    fireEvent.click(screen.getAllByRole('button', { name: /^2026-07-14/ })[0]);
    fireEvent.click(getEditorBtn('공가'));
    fireEvent.click(screen.getAllByRole('button', { name: /^2026-07-13/ })[0]);
    fireEvent.click(getEditorBtn('성과제'));
    expect(await screen.findByRole('status')).toHaveTextContent(/기존 일정이 있어 자동 배치를 건너뛰었습니다/);
    expect(screen.getAllByRole('button', { name: /^2026-07-14/ })[0].getAttribute('aria-label')).toContain('공가');
    expect(screen.getAllByRole('button', { name: /^2026-07-13/ })[0].getAttribute('aria-label')).not.toContain('성과제');

    // Clear 2026-07-14 so we can test 원탭 칠하기 성과제 brush toggle-off
    fireEvent.click(screen.getAllByRole('button', { name: /^2026-07-14/ })[0]);
    fireEvent.click(screen.getByRole('button', { name: '삭제' }));

    // 3. 원탭 칠하기 성과제 brush toggles off the full triple when tapping an already-painted 성과제 day
    fireEvent.click(screen.getAllByRole('button', { name: '성과제 1차(3일)' })[0]);
    fireEvent.click(screen.getAllByRole('button', { name: /^2026-07-13/ })[0]);
    for (const d of ['2026-07-13', '2026-07-14', '2026-07-15']) {
      expect(screen.getAllByRole('button', { name: new RegExp(`^${d}`) })[0].getAttribute('aria-label')).toContain('성과제');
    }
    fireEvent.click(screen.getAllByRole('button', { name: /^2026-07-13/ })[0]);
    expect(await screen.findByRole('status')).toHaveTextContent(/배치를 해제했습니다/);
    for (const d of ['2026-07-13', '2026-07-14', '2026-07-15']) {
      expect(screen.getAllByRole('button', { name: new RegExp(`^${d}`) })[0].getAttribute('aria-label')).not.toContain('성과제');
    }
  });
});
