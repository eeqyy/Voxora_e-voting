// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { ThemeToggle } from '@/components/ui/ThemeToggle';
import { HomeLiveHero } from '@/components/voting/HomeLiveHero';
import { PublicVotingClient } from '@/components/voting/PublicVotingClient';
import { StageLeaderboardClient } from '@/components/leaderboard/StageLeaderboardClient';
import { JurySlotForm } from '@/components/admin/scoring/JurySlotForm';
import { JuryRankingsView } from '@/components/admin/scoring/JuryRankingsView';
import { AdminLoginForm } from '@/app/admin/login/AdminLoginForm';
import type { PublicLeaderboardPayload } from '@/lib/public-event-data';
import type { Contingent, EventConfig, JuryCategory } from '@/types/domain';

vi.mock('next/navigation', () => ({
  useRouter: () => ({ push: vi.fn(), refresh: vi.fn(), replace: vi.fn() }),
}));

vi.mock('@/lib/supabase/client', () => ({
  createBrowserSupabase: () => ({
    channel: () => {
      const chan = {
        on: () => chan,
        subscribe: () => chan,
      };
      return chan;
    },
    removeChannel: vi.fn(),
    auth: {
      signInWithOAuth: vi.fn().mockResolvedValue({ error: null }),
      signOut: vi.fn().mockResolvedValue({ error: null }),
    },
  }),
}));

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
  return storage;
}

function makeSamplePayload(): PublicLeaderboardPayload {
  const now = Date.now();
  return {
    event: {
      id: '11111111-1111-4111-8111-111111111111',
      slug: 'lkbb-garuda-2026',
      name: 'LKBB Garuda Arena 2026',
      isActive: true,
      isFrozen: false,
      votingStartAt: new Date(now - 3600_000).toISOString(),
      votingEndAt: new Date(now + 7200_000).toISOString(),
      votePrice: 2000,
      freeVoteEnabled: true,
      paidVoteEnabled: true,
    },
    voteCategories: [
      {
        id: 'cat-smp-1',
        eventId: '11111111-1111-4111-8111-111111111111',
        division: 'SMP',
        name: 'Pasukan Terfavorit SMP',
        sortOrder: 1,
      },
      {
        id: 'cat-sma-1',
        eventId: '11111111-1111-4111-8111-111111111111',
        division: 'SMA',
        name: 'Pasukan Terfavorit SMA',
        sortOrder: 1,
      },
    ],
    contingents: [
      {
        id: 'c-smp-1',
        eventId: '11111111-1111-4111-8111-111111111111',
        division: 'SMP',
        displayNumber: 1,
        schoolName: 'SMPN 1 Bandung',
        teamName: 'Garuda Muda',
        originCity: 'Bandung',
        photoUrl: null,
      },
      {
        id: 'c-smp-2',
        eventId: '11111111-1111-4111-8111-111111111111',
        division: 'SMP',
        displayNumber: 2,
        schoolName: 'SMPN 5 Cimahi',
        teamName: 'Cakra',
        originCity: 'Cimahi',
        photoUrl: null,
      },
    ],
    leaderboards: [
      {
        voteCategoryId: 'cat-smp-1',
        voteCategoryName: 'Pasukan Terfavorit SMP',
        division: 'SMP',
        rows: [
          {
            contingentId: 'c-smp-2',
            displayNumber: 2,
            schoolName: 'SMPN 5 Cimahi',
            teamName: 'Cakra',
            originCity: 'Cimahi',
            photoUrl: null,
            division: 'SMP',
            totalVotes: 300,
          },
          {
            contingentId: 'c-smp-1',
            displayNumber: 1,
            schoolName: 'SMPN 1 Bandung',
            teamName: 'Garuda Muda',
            originCity: 'Bandung',
            photoUrl: null,
            division: 'SMP',
            totalVotes: 200,
          },
        ],
      },
      {
        voteCategoryId: 'cat-sma-1',
        voteCategoryName: 'Pasukan Terfavorit SMA',
        division: 'SMA',
        rows: [],
      },
    ],
    tickerMessages: [
      'Raka mendukung SMPN 5 Cimahi (+10 suara): "Tampil solid!"',
      'Alumni 2021 mendukung SMPN 1 Bandung (+5 suara): "Semangat juara!"',
    ],
  };
}

describe('Garuda Arena UI Redesign Interactive Controls', () => {
  beforeEach(() => {
    installMemoryStorage();
    document.documentElement.removeAttribute('data-theme');
    Element.prototype.scrollIntoView = vi.fn();
  });

  afterEach(() => {
    cleanup();
  });

  it('toggles Light and Dark theme and persists selection to localStorage', () => {
    render(<ThemeToggle />);

    const toggleBtn = screen.getByRole('button', {
      name: /Beralih ke mode gelap arena/i,
    });
    fireEvent.click(toggleBtn);

    expect(document.documentElement.getAttribute('data-theme')).toBe('dark');
    expect(window.localStorage.getItem('evoting:theme')).toBe('dark');

    const backToLightBtn = screen.getByRole('button', {
      name: /Beralih ke mode terang lapangan/i,
    });
    fireEvent.click(backToLightBtn);

    expect(document.documentElement.getAttribute('data-theme')).toBe('light');
    expect(window.localStorage.getItem('evoting:theme')).toBe('light');
  });

  it('switches HomeLiveHero between Voter QR tab, copy voting link action, and Stage Projector info tab', async () => {
    Object.assign(navigator, {
      clipboard: { writeText: vi.fn().mockResolvedValue(undefined) },
    });

    const payload = makeSamplePayload();
    render(<HomeLiveHero featuredEvent={payload.event} />);

    expect(screen.getByText(/Akses Cepat Tribun/i)).toBeTruthy();

    fireEvent.click(screen.getByRole('button', { name: /Salin tautan halaman voting/i }));
    expect(await screen.findByText(/Tersalin/i)).toBeTruthy();

    fireEvent.click(screen.getByRole('tab', { name: /Info Mode Panggung/i }));
    expect(screen.getByText(/Tampilan Proyektor \/ LED 16:9/i)).toBeTruthy();

    fireEvent.click(screen.getByRole('tab', { name: /Scan HP Supporter/i }));
    expect(screen.getByText(/Akses Cepat Tribun/i)).toBeTruthy();
  });

  it('supports Escape modal dismissal, QRIS +/- quantity steppers, and search clear in PublicVotingClient', () => {
    const payload = makeSamplePayload();
    render(
      <PublicVotingClient
        initialData={payload}
        initialUser={null}
        initialFreeVotedCategoryIds={[]}
      />
    );

    // Search filter and instant clear button
    const searchInput = screen.getByLabelText('Cari kontingen') as HTMLInputElement;
    fireEvent.change(searchInput, { target: { value: 'Cimahi' } });
    expect(screen.queryByText('SMPN 1 Bandung')).toBeNull();

    fireEvent.click(screen.getByRole('button', { name: /Bersihkan kata kunci pencarian/i }));
    expect(screen.getByText('SMPN 1 Bandung')).toBeTruthy();

    // Open VoteBottomSheet, test +/- steppers, then close via Escape
    const voteButtons = screen.getAllByRole('button', { name: /^VOTE$/i });
    fireEvent.click(voteButtons[0]);
    expect(screen.getByRole('dialog')).toBeTruthy();

    fireEvent.click(screen.getByRole('button', { name: /^Dukungan QRIS$/i }));
    const qtyInput = screen.getByLabelText(/Jumlah Kustom/i) as HTMLInputElement;
    expect(qtyInput.value).toBe('1');

    fireEvent.click(screen.getByRole('button', { name: 'Tambah 1 suara' }));
    expect(qtyInput.value).toBe('2');

    fireEvent.click(screen.getByRole('button', { name: 'Kurangi 1 suara' }));
    expect(qtyInput.value).toBe('1');

    fireEvent.keyDown(window, { key: 'Escape' });
    expect(screen.queryByRole('dialog')).toBeNull();

    // Open DigitalReceiptModal and close via Escape
    fireEvent.click(screen.getByRole('button', { name: /Bukti Pilih/i }));
    expect(screen.getByRole('dialog')).toBeTruthy();
    fireEvent.keyDown(window, { key: 'Escape' });
    expect(screen.queryByRole('dialog')).toBeNull();
  });

  it('supports StageLeaderboardClient direct category tabs, MC spotlight, ticker pause, and stage theme toggle', () => {
    const payload = makeSamplePayload();
    const { container } = render(<StageLeaderboardClient initialData={payload} />);

    // Default night-pour surface
    expect(container.querySelector('[data-surface="night-pour"]')).toBeTruthy();

    // Toggle MC spotlight on #1 podium card
    const podiumCard = screen.getByRole('button', { name: /SMPN 5 Cimahi/i });
    expect(podiumCard.getAttribute('aria-pressed')).toBe('false');
    fireEvent.click(podiumCard);
    expect(podiumCard.getAttribute('aria-pressed')).toBe('true');
    expect(screen.getByText('Disorot di Panggung')).toBeTruthy();

    // Pause ticker rotation
    const tickerPauseBtn = screen.getByRole('button', {
      name: /Jeda pergantian pesan tribun/i,
    });
    fireEvent.click(tickerPauseBtn);
    expect(
      screen.getByRole('button', { name: /Lanjutkan pergantian pesan tribun/i })
    ).toBeTruthy();

    // Switch stage surface to daylight mode
    fireEvent.click(
      screen.getByRole('button', { name: /Beralih ke mode panggung terang/i })
    );
    expect(container.querySelector('[data-surface="night-pour"]')).toBeNull();

    // Jump directly to SMA category tab
    fireEvent.click(screen.getByRole('tab', { name: /Pasukan Terfavorit SMA/i }));
    expect(screen.getByText(/Seluruh kontingen pada kategori ini berada di 3 besar/i)).toBeTruthy();
  });

  it('supports tactile -5/-1/+1/+5 score steppers in JurySlotForm and penalty presets in JuryRankingsView', () => {
    const event: EventConfig = {
      id: 'evt-1',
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
    const categories: JuryCategory[] = [
      { id: 'cat-pbb', event_id: 'evt-1', name: 'PBB', min_score: 0, max_score: 100, sort_order: 1 },
    ];
    const contingents: Contingent[] = [
      {
        id: 'cnt-1',
        event_id: 'evt-1',
        division: 'SMP',
        display_number: 1,
        school_name: 'SMPN 1 Bandung',
        team_name: 'Pasbara',
        origin_city: 'Bandung',
        photo_url: null,
      },
    ];

    render(
      <JurySlotForm
        event={event}
        division="SMP"
        categories={categories}
        contingents={contingents}
        scores={[]}
        onScoreSaved={vi.fn()}
      />
    );

    const pbbInput = screen.getByLabelText(/PBB \(wajib\)/i) as HTMLInputElement;
    // Empty input starts from midpoint (50) + 5 = 55
    fireEvent.click(screen.getByRole('button', { name: 'Tambah 5 poin PBB' }));
    expect(pbbInput.value).toBe('55');

    fireEvent.click(screen.getByRole('button', { name: 'Tambah 1 poin PBB' }));
    expect(pbbInput.value).toBe('56');

    fireEvent.click(screen.getByRole('button', { name: 'Kurangi 1 poin PBB' }));
    expect(pbbInput.value).toBe('55');

    fireEvent.click(screen.getByRole('button', { name: 'Kurangi 5 poin PBB' }));
    expect(pbbInput.value).toBe('50');

    cleanup();

    render(
      <JuryRankingsView
        event={event}
        division="SMP"
        categories={categories}
        contingents={contingents}
        penalties={[]}
        rankings={{ division: 'SMP', overallRankings: [], categoryRankings: [] }}
        onPenaltyChanged={vi.fn()}
      />
    );

    const penaltyInput = screen.getByLabelText(/Poin pengurangan \(wajib\)/i) as HTMLInputElement;
    fireEvent.click(screen.getByRole('button', { name: '-25' }));
    expect(penaltyInput.value).toBe('25');
  });

  it('validates empty AdminLoginForm submit and toggles Lihat/Sembunyi password visibility with zero console errors', () => {
    const errorSpy = vi.spyOn(console, 'error');
    render(<AdminLoginForm nextPath="/admin" />);

    fireEvent.click(screen.getByRole('button', { name: /Masuk Dashboard Admin/i }));
    expect(
      screen.getByText(/Masukkan email dan kata sandi panitia terlebih dahulu/i)
    ).toBeTruthy();

    const passwordInput = screen.getByLabelText(/Kata sandi/i) as HTMLInputElement;
    expect(passwordInput.type).toBe('password');

    fireEvent.click(screen.getByRole('button', { name: /Lihat/i }));
    expect(passwordInput.type).toBe('text');

    fireEvent.click(screen.getByRole('button', { name: /Sembunyi/i }));
    expect(passwordInput.type).toBe('password');
    expect(errorSpy).not.toHaveBeenCalled();
  });
});
