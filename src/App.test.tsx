import 'fake-indexeddb/auto';
import { beforeEach, describe, expect, it } from 'vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import App from './App';
import { clearAllStoredState } from './storage/backup';
import { PlannerProvider } from './state/usePlannerStore';

describe('AirForce Crew Leave App integration', () => {
  beforeEach(async () => {
    localStorage.clear();
    await clearAllStoredState();
  });

  it('completes onboarding, adds mileage with ordinal & step-6 badge, and adds custom grant with expiry', async () => {
    render(
      <PlannerProvider>
        <App />
      </PlannerProvider>,
    );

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
    render(
      <PlannerProvider>
        <App />
      </PlannerProvider>,
    );

    const manualBtn = await screen.findByRole('button', { name: '입대일 직접 입력' });
    fireEvent.click(manualBtn);
    const enlistInput = screen.getByLabelText('입대일') as HTMLInputElement;
    fireEvent.change(enlistInput, { target: { value: '2025-01-01' } });
    expect(enlistInput.value).toBe('2025-01-01');

    fireEvent.click(screen.getByRole('button', { name: /기수 선택/ }));
    expect(screen.getByText(/입대 2026-04-20/)).toBeInTheDocument();
  });

  it('shows validation error in SettingsPanel when enlistment date is cleared without crashing', async () => {
    render(
      <PlannerProvider>
        <App />
      </PlannerProvider>,
    );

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
    render(
      <PlannerProvider>
        <App />
      </PlannerProvider>,
    );

    expect(await screen.findByText('저장된 데이터가 손상되었습니다')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /바로 시작하기/ })).not.toBeInTheDocument();
  });
});
