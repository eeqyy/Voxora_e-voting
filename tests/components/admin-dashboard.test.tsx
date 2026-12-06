// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { AdminDashboardWorkspace } from '@/components/admin/AdminDashboardWorkspace';
import { AdminAuditWorkspace } from '@/components/admin/AdminAuditWorkspace';
import { ContingentManagerSection } from '@/components/admin/ContingentManagerSection';
import { EventControlsSection } from '@/components/admin/EventControlsSection';
import type { AuditLog, Contingent, EventConfig } from '@/types/domain';

let forceTransitionPending = false;
let currentPathname = '/admin';
let currentSearchParams = new URLSearchParams('');
const mockRefresh = vi.fn();
const mockReplace = vi.fn((url: string) => {
  const query = url.split('?')[1] ?? '';
  currentSearchParams = new URLSearchParams(query);
});

vi.mock('react', async () => {
  const actual = await vi.importActual<typeof import('react')>('react');
  return {
    ...actual,
    useTransition: () => {
      const [pending, start] = actual.useTransition();
      return [forceTransitionPending || pending, start] as const;
    },
  };
});

vi.mock('next/navigation', () => ({
  useRouter: () => ({
    replace: mockReplace,
    refresh: mockRefresh,
  }),
  usePathname: () => currentPathname,
  useSearchParams: () => currentSearchParams,
}));

const EVT_1_ID = '11111111-1111-4111-8111-111111111111';
const EVT_2_ID = '22222222-2222-4222-8222-222222222222';

const EVENT_1: EventConfig = {
  id: EVT_1_ID,
  slug: 'lkbb-garuda-2026',
  name: 'LKBB Garuda 2026',
  is_active: true,
  voting_start_at: '2026-12-10T08:00:00.000Z',
  voting_end_at: '2026-12-10T18:00:00.000Z',
  is_frozen: false,
  vote_price: 2000,
  free_vote_enabled: true,
  paid_vote_enabled: true,
  jury_count: 2,
  jury_slot_labels: ['Juri 1', 'Juri 2'],
  is_jury_locked: false,
  created_at: '2026-12-06T00:00:00.000Z',
};

const CONTINGENTS: Contingent[] = [
  {
    id: 'cnt-smp-1',
    event_id: EVT_1_ID,
    division: 'SMP',
    display_number: 1,
    school_name: 'SMPN 1 Bandung',
    team_name: 'Pasbara',
    origin_city: 'Bandung',
    photo_url: null,
  },
  {
    id: 'cnt-smp-2',
    event_id: EVT_1_ID,
    division: 'SMP',
    display_number: 2,
    school_name: 'SMPN 2 Bandung',
    team_name: 'Cakra',
    origin_city: 'Bandung',
    photo_url: null,
  },
];

function makeAuditLog(index: number): AuditLog {
  return {
    id: `log-${index}`,
    event_id: EVT_1_ID,
    actor_type: 'admin',
    actor_id: 'admin-1',
    action: `ACTION_${index}`,
    entity_type: 'event',
    entity_id: EVT_1_ID,
    metadata: { step: index },
    ip_address: '127.0.0.1',
    created_at: '2026-12-06T12:00:00.000Z',
  };
}

describe('AdminDashboardWorkspace, AdminAuditWorkspace, & Admin Section regressions', () => {
  beforeEach(() => {
    forceTransitionPending = false;
    currentPathname = '/admin';
    currentSearchParams = new URLSearchParams('');
    mockRefresh.mockClear();
    mockReplace.mockClear();
    vi.restoreAllMocks();
  });

  afterEach(() => {
    cleanup();
  });

  it('keeps EventControlsSection and its saveSuccess banner mounted while router.refresh() is pending', async () => {
    const fetchMock = vi.fn().mockResolvedValue({
      ok: true,
      status: 200,
      json: async () => ({ event: { ...EVENT_1, name: 'LKBB Garuda Updated' } }),
    });
    vi.stubGlobal('fetch', fetchMock);

    const { rerender } = render(
      <AdminDashboardWorkspace
        adminDisplayName="Panitia Utama"
        events={[EVENT_1]}
        selectedEvent={EVENT_1}
        contingents={CONTINGENTS}
        latePaidTransactions={[]}
        totalValidVotes={10}
        serverError={null}
        initialDivision="SMP"
        initialTab="controls"
      />
    );

    const saveButton = screen.getByRole('button', { name: /Simpan Pengaturan Event/i });
    fireEvent.click(saveButton);

    await waitFor(() => {
      expect(
        screen.getByText('Pengaturan event berhasil disimpan dan dicatat ke audit log.')
      ).toBeTruthy();
    });

    // Simulate router.refresh() in-flight pending state
    forceTransitionPending = true;
    rerender(
      <AdminDashboardWorkspace
        adminDisplayName="Panitia Utama"
        events={[EVENT_1]}
        selectedEvent={EVENT_1}
        contingents={CONTINGENTS}
        latePaidTransactions={[]}
        totalValidVotes={10}
        serverError={null}
        initialDivision="SMP"
        initialTab="controls"
      />
    );

    expect(screen.queryByLabelText('Memuat data dashboard')).toBeNull();
    expect(
      screen.getByText('Pengaturan event berhasil disimpan dan dicatat ke audit log.')
    ).toBeTruthy();
    expect(
      (screen.getByRole('button', { name: /Muat ulang data dashboard/i }) as HTMLButtonElement)
        .disabled
    ).toBe(true);

    // Simulate router.refresh() completing with refreshed event object (same ID)
    forceTransitionPending = false;
    rerender(
      <AdminDashboardWorkspace
        adminDisplayName="Panitia Utama"
        events={[{ ...EVENT_1, name: 'LKBB Garuda Updated' }]}
        selectedEvent={{ ...EVENT_1, name: 'LKBB Garuda Updated' }}
        contingents={CONTINGENTS}
        latePaidTransactions={[]}
        totalValidVotes={10}
        serverError={null}
        initialDivision="SMP"
        initialTab="controls"
      />
    );

    expect(
      screen.getByText('Pengaturan event berhasil disimpan dan dicatat ke audit log.')
    ).toBeTruthy();
  });

  it('avoids duplicate initial mount fetch when syncing default eventId and supports pagination', async () => {
    currentPathname = '/admin/audit';
    currentSearchParams = new URLSearchParams('');

    const fetchMock = vi.fn((url: string) => {
      const parsed = new URL(url, 'http://localhost');
      const offset = Number(parsed.searchParams.get('offset') ?? '0');
      const actorType = parsed.searchParams.get('actorType') ?? 'all';
      const logs =
        offset === 0
          ? Array.from({ length: 100 }, (_, i) => makeAuditLog(i + 1))
          : Array.from({ length: 20 }, (_, i) => makeAuditLog(101 + i));

      return Promise.resolve({
        ok: true,
        status: 200,
        json: async () => ({
          events: [EVENT_1],
          event: EVENT_1,
          logs,
          totalCount: 120,
          filters: { eventId: EVENT_1.id, actorType, action: '' },
        }),
      });
    });
    vi.stubGlobal('fetch', fetchMock);

    const { rerender } = render(
      <AdminAuditWorkspace
        adminDisplayName="Panitia Utama"
        initialEventId={null}
        initialActorType="all"
        initialAction=""
      />
    );

    await waitFor(() => {
      expect(screen.getByText('ACTION_1')).toBeTruthy();
    });

    expect(mockReplace).toHaveBeenCalledWith(
      `/admin/audit?eventId=${EVT_1_ID}`,
      { scroll: false }
    );

    // Simulate Next.js updating searchParams from router.replace
    rerender(
      <AdminAuditWorkspace
        adminDisplayName="Panitia Utama"
        initialEventId={null}
        initialActorType="all"
        initialAction=""
      />
    );

    // Still only 1 fetch — no duplicate fetch after syncing default eventId
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(screen.getByText('Menampilkan 1–100 dari 120 baris')).toBeTruthy();
    expect(screen.getByText('Halaman 1 dari 2')).toBeTruthy();

    const prevBtn = screen.getByRole('button', { name: 'Sebelumnya' }) as HTMLButtonElement;
    const nextBtn = screen.getByRole('button', { name: 'Berikutnya' }) as HTMLButtonElement;
    expect(prevBtn.disabled).toBe(true);
    expect(nextBtn.disabled).toBe(false);

    // Navigate to page 2
    fireEvent.click(nextBtn);

    await waitFor(() => {
      expect(fetchMock).toHaveBeenCalledTimes(2);
    });
    expect(fetchMock.mock.calls[1][0]).toContain('offset=100');
    expect(fetchMock.mock.calls[1][0]).toContain('limit=100');

    await waitFor(() => {
      expect(screen.getByText('ACTION_101')).toBeTruthy();
    });
    expect(screen.getByText('Menampilkan 101–120 dari 120 baris')).toBeTruthy();
    expect(screen.getByText('Halaman 2 dari 2')).toBeTruthy();
    expect((screen.getByRole('button', { name: 'Sebelumnya' }) as HTMLButtonElement).disabled).toBe(false);
    expect((screen.getByRole('button', { name: 'Berikutnya' }) as HTMLButtonElement).disabled).toBe(true);

    // Changing actor filter resets offset to 0
    fireEvent.click(screen.getByRole('button', { name: 'Admin & Juri' }));
    rerender(
      <AdminAuditWorkspace
        adminDisplayName="Panitia Utama"
        initialEventId={null}
        initialActorType="all"
        initialAction=""
      />
    );

    await waitFor(() => {
      expect(fetchMock).toHaveBeenCalledTimes(3);
    });
    expect(fetchMock.mock.calls[2][0]).toContain('actorType=admin');
    expect(fetchMock.mock.calls[2][0]).toContain('offset=0');
  });

  it('syncs ContingentManagerSection displayNumber default when division or eventId changes', () => {
    const { rerender } = render(
      <ContingentManagerSection
        eventId={EVT_1_ID}
        division="SMP"
        contingents={CONTINGENTS}
        onDivisionChange={vi.fn()}
        onContingentsChanged={vi.fn()}
      />
    );

    const numberInput = screen.getByLabelText('No. Tampil') as HTMLInputElement;
    expect(numberInput.value).toBe('3');

    rerender(
      <ContingentManagerSection
        eventId={EVT_1_ID}
        division="SMA"
        contingents={CONTINGENTS}
        onDivisionChange={vi.fn()}
        onContingentsChanged={vi.fn()}
      />
    );
    expect(numberInput.value).toBe('1');

    rerender(
      <ContingentManagerSection
        eventId={EVT_2_ID}
        division="SMA"
        contingents={[]}
        onDivisionChange={vi.fn()}
        onContingentsChanged={vi.fn()}
      />
    );
    expect(numberInput.value).toBe('1');
  });

  it('uses text-accent-ink for helper subtitles inside active bg-accent toggle panels', () => {
    render(
      <EventControlsSection
        event={{ ...EVENT_1, is_frozen: true, is_jury_locked: true }}
        totalContingents={2}
        totalValidVotes={10}
        latePaidCount={0}
        onEventUpdated={vi.fn()}
        onEventCreated={vi.fn()}
      />
    );

    const freezeSubtitle = screen.getByText(
      'Sembunyikan total suara publik menjelang penutupan'
    );
    const juryLockSubtitle = screen.getByText(
      'Cegah perubahan nilai dan penalti setelah finalisasi'
    );

    expect(freezeSubtitle.className).toContain('text-accent-ink');
    expect(freezeSubtitle.className).not.toContain('text-ink-2');
    expect(juryLockSubtitle.className).toContain('text-accent-ink');
    expect(juryLockSubtitle.className).not.toContain('text-ink-2');
  });
});
