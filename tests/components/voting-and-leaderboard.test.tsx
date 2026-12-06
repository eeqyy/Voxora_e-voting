// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { PublicVotingClient } from '@/components/voting/PublicVotingClient';
import { StageLeaderboardClient } from '@/components/leaderboard/StageLeaderboardClient';
import type { PublicLeaderboardPayload } from '@/lib/public-event-data';

const mockChannelOn = vi.fn();
const mockChannelSubscribe = vi.fn();
const mockRemoveChannel = vi.fn();
const mockSignInWithOAuth = vi.fn();
const mockSignOut = vi.fn();

let realtimeStatusCallback: ((status: string) => void) | null = null;

vi.mock('@/lib/supabase/client', () => ({
  createBrowserSupabase: () => ({
    auth: {
      signInWithOAuth: mockSignInWithOAuth,
      signOut: mockSignOut,
    },
    channel: () => {
      const channelObj = {
        on: (...args: unknown[]) => {
          mockChannelOn(...args);
          return channelObj;
        },
        subscribe: (cb?: (status: string) => void) => {
          mockChannelSubscribe(cb);
          if (cb) {
            realtimeStatusCallback = cb;
            cb('SUBSCRIBED');
          }
          return channelObj;
        },
      };
      return channelObj;
    },
    removeChannel: mockRemoveChannel,
  }),
}));

function buildPayload(overrides?: { isFrozen?: boolean }): PublicLeaderboardPayload {
  const isFrozen = overrides?.isFrozen ?? false;
  const now = Date.now();
  const votingStartAt = new Date(now - 3600_000).toISOString();
  const votingEndAt = new Date(now + 7200_000).toISOString();

  return {
    event: {
      id: '11111111-1111-4111-8111-111111111111',
      slug: 'lkbb-garuda-2026',
      name: 'LKBB Garuda Nusantara 2026',
      isActive: true,
      isFrozen,
      votingStartAt,
      votingEndAt,
      votePrice: 2000,
      freeVoteEnabled: true,
      paidVoteEnabled: true,
    },
    voteCategories: [
      {
        id: 'cat-smp-fav',
        eventId: '11111111-1111-4111-8111-111111111111',
        division: 'SMP',
        name: 'Pasukan Terfavorit SMP',
        sortOrder: 1,
      },
      {
        id: 'cat-smp-danton',
        eventId: '11111111-1111-4111-8111-111111111111',
        division: 'SMP',
        name: 'Danton Terfavorit SMP',
        sortOrder: 2,
      },
      {
        id: 'cat-sma-fav',
        eventId: '11111111-1111-4111-8111-111111111111',
        division: 'SMA',
        name: 'Pasukan Terfavorit SMA',
        sortOrder: 1,
      },
    ],
    contingents: [
      {
        id: 'cont-smp-1',
        eventId: '11111111-1111-4111-8111-111111111111',
        division: 'SMP',
        displayNumber: 1,
        schoolName: 'SMPN 1 Bandung',
        teamName: 'Pasbara Alpha',
        originCity: 'Bandung',
        photoUrl: null,
      },
      {
        id: 'cont-smp-2',
        eventId: '11111111-1111-4111-8111-111111111111',
        division: 'SMP',
        displayNumber: 2,
        schoolName: 'SMPN 5 Cimahi',
        teamName: 'Cakra Muda',
        originCity: 'Cimahi',
        photoUrl: null,
      },
      {
        id: 'cont-sma-1',
        eventId: '11111111-1111-4111-8111-111111111111',
        division: 'SMA',
        displayNumber: 1,
        schoolName: 'SMAN 3 Bandung',
        teamName: 'Garuda Utama',
        originCity: 'Bandung',
        photoUrl: null,
      },
    ],
    leaderboards: [
      {
        voteCategoryId: 'cat-smp-fav',
        voteCategoryName: 'Pasukan Terfavorit SMP',
        division: 'SMP',
        rows: [
          {
            contingentId: 'cont-smp-2',
            displayNumber: 2,
            schoolName: 'SMPN 5 Cimahi',
            teamName: 'Cakra Muda',
            originCity: 'Cimahi',
            photoUrl: null,
            division: 'SMP',
            totalVotes: isFrozen ? null : 245,
          },
          {
            contingentId: 'cont-smp-1',
            displayNumber: 1,
            schoolName: 'SMPN 1 Bandung',
            teamName: 'Pasbara Alpha',
            originCity: 'Bandung',
            photoUrl: null,
            division: 'SMP',
            totalVotes: isFrozen ? null : 180,
          },
        ],
      },
      {
        voteCategoryId: 'cat-smp-danton',
        voteCategoryName: 'Danton Terfavorit SMP',
        division: 'SMP',
        rows: [
          {
            contingentId: 'cont-smp-1',
            displayNumber: 1,
            schoolName: 'SMPN 1 Bandung',
            teamName: 'Pasbara Alpha',
            originCity: 'Bandung',
            photoUrl: null,
            division: 'SMP',
            totalVotes: isFrozen ? null : 95,
          },
        ],
      },
      {
        voteCategoryId: 'cat-sma-fav',
        voteCategoryName: 'Pasukan Terfavorit SMA',
        division: 'SMA',
        rows: [
          {
            contingentId: 'cont-sma-1',
            displayNumber: 1,
            schoolName: 'SMAN 3 Bandung',
            teamName: 'Garuda Utama',
            originCity: 'Bandung',
            photoUrl: null,
            division: 'SMA',
            totalVotes: isFrozen ? null : 410,
          },
        ],
      },
    ],
    tickerMessages: isFrozen
      ? []
      : ['Budi mendukung SMPN 5 Cimahi (+10 suara) — "Semangat terus!"'],
  };
}

describe('Task 7: PublicVotingClient & StageLeaderboardClient', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
    realtimeStatusCallback = null;
  });

  afterEach(() => {
    cleanup();
  });

  it('filters categories and contingents strictly to the active division SMP vs SMA', () => {
    render(
      <PublicVotingClient
        initialData={buildPayload({ isFrozen: false })}
        initialUser={null}
        initialFreeVotedCategoryIds={[]}
      />
    );

    // Default division is SMP
    expect(screen.getByText('Pasukan Terfavorit SMP')).toBeTruthy();
    expect(screen.getByText('Danton Terfavorit SMP')).toBeTruthy();
    expect(screen.queryByText('Pasukan Terfavorit SMA')).toBeNull();

    expect(screen.getByText('SMPN 1 Bandung')).toBeTruthy();
    expect(screen.getByText('SMPN 5 Cimahi')).toBeTruthy();
    expect(screen.queryByText('SMAN 3 Bandung')).toBeNull();

    // Switch to SMA
    fireEvent.click(screen.getByRole('button', { name: /SMA/i }));

    expect(screen.getByText('Pasukan Terfavorit SMA')).toBeTruthy();
    expect(screen.queryByText('Pasukan Terfavorit SMP')).toBeNull();
    expect(screen.getByText('SMAN 3 Bandung')).toBeTruthy();
    expect(screen.queryByText('SMPN 1 Bandung')).toBeNull();
  });

  it('hides vote counts and disables sort-by-votes during Freeze Mode while keeping VOTE button active', () => {
    render(
      <PublicVotingClient
        initialData={buildPayload({ isFrozen: true })}
        initialUser={{ id: 'user-1', email: 'pemilih@example.com', fullName: 'Pemilih' }}
        initialFreeVotedCategoryIds={[]}
      />
    );

    // Vote numbers must not appear
    expect(screen.queryByText('245')).toBeNull();
    expect(screen.queryByText('180')).toBeNull();

    // Lock / hidden state indicator appears
    expect(screen.getAllByText(/Suara dikunci/i).length).toBeGreaterThan(0);

    // Sort by most votes must be disabled
    const sortByVotesBtn = screen.getByRole('button', { name: /Suara Terbanyak/i });
    expect((sortByVotesBtn as HTMLButtonElement).disabled).toBe(true);

    // VOTE buttons must remain active
    const voteButtons = screen.getAllByRole('button', { name: /^VOTE$/i });
    expect(voteButtons.length).toBe(2);
    voteButtons.forEach((btn) => {
      expect((btn as HTMLButtonElement).disabled).toBe(false);
    });

    // Clicking VOTE opens the bottom sheet even during Freeze Mode
    fireEvent.click(voteButtons[0]);
    expect(screen.getByRole('dialog')).toBeTruthy();
    expect(screen.getByText(/Kirim 1 Suara Gratis/i)).toBeTruthy();
  });

  it('shows used free vote notice and submits QRIS paid vote with quick chips in VoteBottomSheet', async () => {
    const fetchMock = vi.fn().mockResolvedValue({
      ok: true,
      status: 201,
      json: async () => ({
        orderId: 'QRIS-TEST-001',
        eventId: '11111111-1111-4111-8111-111111111111',
        voteCategoryId: 'cat-smp-fav',
        contingentId: 'cont-smp-1',
        voteQuantity: 10,
        amount: 20000,
        status: 'PENDING',
        qrisPayload: '000201010212MOCKQRIS',
        qrisUrl: 'https://sandbox.midtrans.com/qris/QRIS-TEST-001',
        paidAt: null,
        expiresAt: new Date(Date.now() + 900_000).toISOString(),
      }),
    });
    vi.stubGlobal('fetch', fetchMock);

    render(
      <PublicVotingClient
        initialData={buildPayload({ isFrozen: false })}
        initialUser={{ id: 'user-1', email: 'pemilih@example.com', fullName: 'Pemilih' }}
        initialFreeVotedCategoryIds={['cat-smp-fav']}
      />
    );

    const voteButtons = screen.getAllByRole('button', { name: /^VOTE$/i });
    fireEvent.click(voteButtons[0]);

    expect(
      screen.getByText(/Suara Gratis Sudah Terpakai\. Tambah Suara via QRIS/i)
    ).toBeTruthy();

    // Switch to Paid QRIS mode
    fireEvent.click(screen.getByRole('button', { name: /^Dukungan QRIS$/i }));

    // Click +10 quick chip
    fireEvent.click(screen.getByRole('button', { name: '+10' }));
    expect(screen.getByText(/20\.000/)).toBeTruthy();

    fireEvent.click(screen.getByRole('button', { name: /Buat Kode QRIS/i }));

    await waitFor(() => {
      expect(fetchMock).toHaveBeenCalledWith(
        '/api/votes/qris/create',
        expect.objectContaining({ method: 'POST' })
      );
    });

    expect(await screen.findByText(/QRIS-TEST-001/i)).toBeTruthy();
  });

  it('renders StageLeaderboardClient in Night Pour and hides vote counts & ticker during Freeze Mode', () => {
    const { container } = render(
      <StageLeaderboardClient initialData={buildPayload({ isFrozen: true })} />
    );

    const surface = container.querySelector('[data-surface="night-pour"]');
    expect(surface).toBeTruthy();

    // Freeze message displayed
    expect(
      screen.getAllByText(/Perolehan Suara Dikunci Menjelang Pengumuman/i).length
    ).toBeGreaterThan(0);

    // Vote numbers and support ticker message must NOT appear
    expect(screen.queryByText('245')).toBeNull();
    expect(screen.queryByText(/Semangat terus!/i)).toBeNull();
  });

  it('displays Offline / Reconnecting banner when Realtime disconnects without clearing existing standings', () => {
    render(<StageLeaderboardClient initialData={buildPayload({ isFrozen: false })} />);

    // Initial standings visible
    expect(screen.getByText('SMPN 5 Cimahi')).toBeTruthy();
    expect(screen.getByText('245')).toBeTruthy();

    // Simulate realtime disconnect
    expect(realtimeStatusCallback).not.toBeNull();
    act(() => {
      realtimeStatusCallback?.('CHANNEL_ERROR');
    });

    expect(screen.getByText(/Offline \/ Reconnecting/i)).toBeTruthy();
    // Existing standings must remain rendered
    expect(screen.getByText('SMPN 5 Cimahi')).toBeTruthy();
    expect(screen.getByText('245')).toBeTruthy();
  });
});
