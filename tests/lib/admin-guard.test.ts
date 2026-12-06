import { describe, it, expect, vi } from 'vitest';
import { verifyAdminAccess } from '@/lib/auth/admin-guard';

describe('verifyAdminAccess', () => {
  it('returns null without querying admin_users when user is not logged in', async () => {
    const lookupAdminFn = vi.fn();

    await expect(verifyAdminAccess(null, lookupAdminFn)).resolves.toBeNull();
    await expect(verifyAdminAccess(undefined, lookupAdminFn)).resolves.toBeNull();
    expect(lookupAdminFn).not.toHaveBeenCalled();
  });

  it('returns null when an authenticated Google OAuth user is not registered in admin_users', async () => {
    const lookupAdminFn = vi.fn().mockResolvedValue(null);

    const result = await verifyAdminAccess(
      { id: 'voter-user-123', email: 'voter@example.com' },
      lookupAdminFn
    );

    expect(lookupAdminFn).toHaveBeenCalledWith('voter-user-123');
    expect(result).toBeNull();
  });

  it('returns { userId, email, displayName } when user is registered in admin_users', async () => {
    const lookupAdminFn = vi.fn().mockResolvedValue({
      user_id: 'admin-user-456',
      email: 'panitia@paskibra.id',
      display_name: 'Panitia Utama',
    });

    const result = await verifyAdminAccess(
      { id: 'admin-user-456', email: 'panitia@paskibra.id' },
      lookupAdminFn
    );

    expect(lookupAdminFn).toHaveBeenCalledWith('admin-user-456');
    expect(result).toEqual({
      userId: 'admin-user-456',
      email: 'panitia@paskibra.id',
      displayName: 'Panitia Utama',
    });
  });
});
