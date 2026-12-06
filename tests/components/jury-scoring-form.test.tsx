// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { JurySlotForm } from '@/components/admin/scoring/JurySlotForm';
import { JuryScoringWorkspace } from '@/components/admin/scoring/JuryScoringWorkspace';
import type { Contingent, EventConfig, JuryCategory, JuryScore } from '@/types/domain';

let currentSearchParams = new URLSearchParams('eventId=evt-1&division=SMP&tab=input');
const mockReplace = vi.fn((url: string) => {
  const query = url.split('?')[1] ?? '';
  currentSearchParams = new URLSearchParams(query);
});

vi.mock('next/navigation', () => ({
  useRouter: () => ({ replace: mockReplace }),
  usePathname: () => '/admin/scoring',
  useSearchParams: () => currentSearchParams,
}));

const EVENT: EventConfig = {
  id: 'evt-1',
  slug: 'lkbb-2026',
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

const CATEGORIES: JuryCategory[] = [
  { id: 'cat-pbb', event_id: 'evt-1', name: 'PBB', min_score: 0, max_score: 100, sort_order: 1 },
  { id: 'cat-danton', event_id: 'evt-1', name: 'Danton', min_score: 0, max_score: 100, sort_order: 2 },
];

const CONTINGENTS_SMP: Contingent[] = [
  {
    id: 'cont-smp-1',
    event_id: 'evt-1',
    division: 'SMP',
    display_number: 1,
    school_name: 'SMPN 1 Bandung',
    team_name: 'Pasbara A',
    origin_city: 'Bandung',
    photo_url: null,
  },
];

const CONTINGENTS_SMA: Contingent[] = [
  {
    id: 'cont-sma-1',
    event_id: 'evt-1',
    division: 'SMA',
    display_number: 1,
    school_name: 'SMAN 3 Bandung',
    team_name: 'Garuda',
    origin_city: 'Bandung',
    photo_url: null,
  },
];

function installMemoryStorage(): Storage {
  const store = new Map<string, string>();
  const storage: Storage = {
    get length() {
      return store.size;
    },
    clear() {
      store.clear();
    },
    getItem(key: string) {
      return store.has(key) ? (store.get(key) ?? null) : null;
    },
    key(index: number) {
      return Array.from(store.keys())[index] ?? null;
    },
    removeItem(key: string) {
      store.delete(key);
    },
    setItem(key: string, value: string) {
      store.set(key, String(value));
    },
  };
  Object.defineProperty(window, 'localStorage', {
    value: storage,
    configurable: true,
    writable: true,
  });
  Object.defineProperty(globalThis, 'localStorage', {
    value: storage,
    configurable: true,
    writable: true,
  });
  return storage;
}

describe('JurySlotForm & JuryScoringWorkspace client state', () => {
  beforeEach(() => {
    installMemoryStorage();
    vi.restoreAllMocks();
    mockReplace.mockClear();
    currentSearchParams = new URLSearchParams('eventId=evt-1&division=SMP&tab=input');
  });

  afterEach(() => {
    cleanup();
  });

  it('keeps inline out-of-range score error visible after typing instead of wiping it', () => {
    render(
      <JurySlotForm
        event={EVENT}
        division="SMP"
        categories={CATEGORIES}
        contingents={CONTINGENTS_SMP}
        scores={[]}
        onScoreSaved={vi.fn()}
      />
    );

    const pbbInput = screen.getByLabelText(/PBB \(wajib\)/i) as HTMLInputElement;
    fireEvent.change(pbbInput, { target: { value: '150' } });

    expect(pbbInput.value).toBe('150');
    expect(pbbInput.getAttribute('aria-invalid')).toBe('true');
    expect(screen.getByText('Nilai PBB harus antara 0 dan 100.')).toBeTruthy();

    // Local draft was persisted without clearing field errors
    const savedDraft = JSON.parse(
      window.localStorage.getItem('draft:evt-1:cont-smp-1:1') ?? '{}'
    );
    expect(savedDraft.scores['cat-pbb']).toBe('150');
  });

  it('preserves pre-existing localStorage draft baseUpdatedAt T1 through edits and submits expectedUpdatedAt T1 when server is T2', async () => {
    const T1 = '2026-12-06T10:00:00.000Z';
    const T2 = '2026-12-06T10:15:00.000Z';

    window.localStorage.setItem(
      'draft:evt-1:cont-smp-1:1',
      JSON.stringify({
        scores: { 'cat-pbb': '88', 'cat-danton': '84' },
        notes: 'Draft awal',
        baseUpdatedAt: T1,
        savedAt: '2026-12-06T10:05:00.000Z',
      })
    );

    const serverScoresT2: JuryScore[] = [
      {
        id: 's1',
        event_id: 'evt-1',
        contingent_id: 'cont-smp-1',
        jury_category_id: 'cat-pbb',
        jury_slot: 1,
        score: 70,
        notes: 'Server T2',
        updated_by: 'admin-2',
        updated_at: T2,
      },
      {
        id: 's2',
        event_id: 'evt-1',
        contingent_id: 'cont-smp-1',
        jury_category_id: 'cat-danton',
        jury_slot: 1,
        score: 75,
        notes: 'Server T2',
        updated_by: 'admin-2',
        updated_at: T2,
      },
    ];

    const fetchMock = vi.fn().mockResolvedValue({
      ok: true,
      status: 200,
      json: async () => ({
        ok: true,
        code: 'SCORES_SAVED',
        updatedAt: '2026-12-06T10:20:00.000Z',
        totalSlotScore: 174,
      }),
    });
    vi.stubGlobal('fetch', fetchMock);

    render(
      <JurySlotForm
        event={EVENT}
        division="SMP"
        categories={CATEGORIES}
        contingents={CONTINGENTS_SMP}
        scores={serverScoresT2}
        onScoreSaved={vi.fn()}
      />
    );

    const pbbInput = screen.getByLabelText(/PBB \(wajib\)/i) as HTMLInputElement;
    expect(pbbInput.value).toBe('88');

    // Edit input after hydration while server is already at T2
    fireEvent.change(pbbInput, { target: { value: '90' } });

    const draftAfterEdit = JSON.parse(
      window.localStorage.getItem('draft:evt-1:cont-smp-1:1') ?? '{}'
    );
    expect(draftAfterEdit.baseUpdatedAt).toBe(T1);

    const submitBtn = screen.getByRole('button', { name: /Simpan Nilai Juri 1/i });
    fireEvent.click(submitBtn);

    await waitFor(() => {
      expect(fetchMock).toHaveBeenCalledTimes(1);
    });

    const [, requestInit] = fetchMock.mock.calls[0];
    const submittedBody = JSON.parse((requestInit as RequestInit).body as string);
    expect(submittedBody.expectedUpdatedAt).toBe(T1);
    expect(submittedBody.scores).toEqual({
      'cat-pbb': 90,
      'cat-danton': 84,
    });
  });

  it('transitions immediately to loading skeleton and hides stale division data when switching SMP to SMA', async () => {
    const smaDeferred: { resolve: ((value: unknown) => void) | null } = {
      resolve: null,
    };

    const fetchMock = vi.fn((url: string) => {
      if (url.includes('division=SMP')) {
        return Promise.resolve({
          ok: true,
          status: 200,
          json: async () => ({
            events: [EVENT],
            event: EVENT,
            division: 'SMP',
            categories: CATEGORIES,
            contingents: CONTINGENTS_SMP,
            scores: [],
            penalties: [],
            rankings: { division: 'SMP', overallRankings: [], categoryRankings: [] },
          }),
        });
      }

      return new Promise((resolve) => {
        smaDeferred.resolve = resolve;
      });
    });
    vi.stubGlobal('fetch', fetchMock);

    const { rerender } = render(
      <JuryScoringWorkspace
        adminDisplayName="Panitia Utama"
        initialEventId="evt-1"
        initialDivision="SMP"
        initialTab="input"
      />
    );

    await waitFor(() => {
      expect(screen.getAllByText('SMPN 1 Bandung').length).toBeGreaterThan(0);
    });

    // Click SMA division button -> updates URL search params and re-renders
    const smaBtn = screen.getByRole('button', { name: 'Divisi SMA' });
    fireEvent.click(smaBtn);

    rerender(
      <JuryScoringWorkspace
        adminDisplayName="Panitia Utama"
        initialEventId="evt-1"
        initialDivision="SMP"
        initialTab="input"
      />
    );

    // Loading skeleton must be visible immediately and stale SMP contingent must be hidden
    expect(screen.getByLabelText('Memuat data penilaian')).toBeTruthy();
    expect(screen.queryByText('SMPN 1 Bandung')).toBeNull();

    // Resolve SMA fetch
    smaDeferred.resolve?.({
      ok: true,
      status: 200,
      json: async () => ({
        events: [EVENT],
        event: EVENT,
        division: 'SMA',
        categories: CATEGORIES,
        contingents: CONTINGENTS_SMA,
        scores: [],
        penalties: [],
        rankings: { division: 'SMA', overallRankings: [], categoryRankings: [] },
      }),
    });

    await waitFor(() => {
      expect(screen.getAllByText('SMAN 3 Bandung').length).toBeGreaterThan(0);
    });
  });

  it('renders AdminNavBar navigation links to /admin and /admin/audit and shows locked indicator', async () => {
    const lockedEvent: EventConfig = { ...EVENT, is_jury_locked: true };
    const fetchMock = vi.fn().mockResolvedValue({
      ok: true,
      status: 200,
      json: async () => ({
        events: [lockedEvent],
        event: lockedEvent,
        division: 'SMP',
        categories: CATEGORIES,
        contingents: CONTINGENTS_SMP,
        scores: [],
        penalties: [],
        rankings: { division: 'SMP', overallRankings: [], categoryRankings: [] },
      }),
    });
    vi.stubGlobal('fetch', fetchMock);

    render(
      <JuryScoringWorkspace
        adminDisplayName="Panitia Utama"
        initialEventId="evt-1"
        initialDivision="SMP"
        initialTab="input"
      />
    );

    await waitFor(() => {
      expect(screen.getAllByText('SMPN 1 Bandung').length).toBeGreaterThan(0);
    });

    const overviewLink = screen.getByRole('link', { name: /Kontrol Event/i });
    const scoringLink = screen.getByRole('link', { name: /Penilaian Juri/i });
    const auditLink = screen.getByRole('link', { name: /Audit & Ekspor/i });

    expect(overviewLink.getAttribute('href')).toBe('/admin?eventId=evt-1');
    expect(scoringLink.getAttribute('href')).toBe('/admin/scoring?eventId=evt-1');
    expect(scoringLink.getAttribute('aria-current')).toBe('page');
    expect(auditLink.getAttribute('href')).toBe('/admin/audit?eventId=evt-1');
    expect(screen.getByText('Terkunci')).toBeTruthy();
  });
});
