import { describe, it, expect, vi, beforeEach } from 'vitest';

const upsert = vi.fn();
const from = vi.fn((_t: string) => ({ upsert }));
vi.mock('@/integrations/supabase/client', () => ({ supabase: { from: (t: string) => from(t) } }));

import { apagarParaMim } from '@/lib/notifications';

beforeEach(() => { upsert.mockReset(); upsert.mockResolvedValue({ error: null }); });

describe('apagarParaMim', () => {
  // A tabela não tem GRANT de UPDATE: sem ignoreDuplicates dá "permission denied" a toda a gente.
  it('grava com ON CONFLICT DO NOTHING, em nome do próprio', async () => {
    await apagarParaMim('n1', 'Ana@X.pt');
    expect(from).toHaveBeenCalledWith('notification_apagadas');
    expect(upsert).toHaveBeenCalledWith(
      { notification_id: 'n1', user_email: 'ana@x.pt' },
      { onConflict: 'notification_id,user_email', ignoreDuplicates: true },
    );
  });

  it('propaga o erro da base de dados', async () => {
    upsert.mockResolvedValue({ error: { code: '42501', message: 'permission denied' } });
    await expect(apagarParaMim('n1', 'ana@x.pt')).rejects.toThrow('permission denied');
  });
});
