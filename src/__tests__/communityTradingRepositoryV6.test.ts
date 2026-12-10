import { describe, expect, it, vi } from 'vitest';
import type { SupabaseClient } from '@supabase/supabase-js';
import type { DemoAsset } from '../data/demo';
import {
  communityTradeRealtimeFilterV7,
  SupabaseCommunityTradingRepositoryV6,
} from '../services/supabase/communityTradingRepositoryV6';

function ownedCard(overrides: Partial<DemoAsset> = {}): DemoAsset {
  return {
    id: 'card-op01-001-base-en',
    catalogId: 'card-op01-001-base-en',
    collectionItemId: 'collection-item-1',
    kind: 'card',
    name: 'Test Card',
    set: 'Romance Dawn',
    setCode: 'OP01',
    number: 'OP01-001',
    rarity: 'Leader',
    variant: 'Regular art',
    language: 'English',
    condition: 'Near Mint',
    quantity: 2,
    addedAt: '2026-07-24T00:00:00.000Z',
    color: 'red',
    quote: { cardmarket: 1, tcgplayer: 1 },
    change: {
      cardmarket: { '1D': null, '1W': null, '1M': null },
      tcgplayer: { '1D': null, '1W': null, '1M': null },
    },
    ...overrides,
  };
}

describe('Supabase community trading repository v6', () => {
  it('builds a bounded, de-duplicated Realtime membership filter', () => {
    expect(communityTradeRealtimeFilterV7([
      '5b46755e-4d45-4f8e-a5aa-d9b2ec8cd602',
      '5b46755e-4d45-4f8e-a5aa-d9b2ec8cd602',
      '8c69fb38-20d5-4e4d-ac66-79aa873dd6d1',
    ])).toBe(
      'community_id=in.(5b46755e-4d45-4f8e-a5aa-d9b2ec8cd602,8c69fb38-20d5-4e4d-ac66-79aa873dd6d1)',
    );
    expect(() => communityTradeRealtimeFilterV7([])).toThrow(/at least one/i);
    expect(() => communityTradeRealtimeFilterV7(['not-a-community'])).toThrow(/invalid identifier/i);
  });

  it('creates a zero-euro giveaway through the atomic RPC using the owned collection row', async () => {
    const rpc = vi.fn().mockResolvedValue({ data: 'trade-post-1', error: null });
    const client = {
      auth: { getUser: vi.fn().mockResolvedValue({ data: { user: { id: 'owner-1' } }, error: null }) },
      rpc,
      from: vi.fn(),
    } as unknown as SupabaseClient;
    const repository = new SupabaseCommunityTradingRepositoryV6(client);

    await repository.create({
      communityId: 'community-1',
      postKind: 'offering_card',
      exchangeMode: 'money',
      primaryAssetId: 'card-op01-001-base-en',
      quantity: 1,
      desiredCondition: 'near_mint',
      cashAmountEuros: '0',
      notes: 'Free to a local player.',
    }, [ownedCard()], [ownedCard()], 'owner-1');

    expect(rpc).toHaveBeenCalledOnce();
    expect(rpc).toHaveBeenCalledWith('create_community_trade_post_v6', expect.objectContaining({
      p_community_id: 'community-1',
      p_post_kind: 'offering_card',
      p_exchange_mode: 'money',
      p_primary_collection_item_id: 'collection-item-1',
      p_primary_card_variant_id: null,
      p_cash_amount_cents: 0,
      p_notes: 'Free to a local player.',
    }));
  });

  it('fails before mutation when the active session belongs to another account', async () => {
    const rpc = vi.fn();
    const client = {
      auth: { getUser: vi.fn().mockResolvedValue({ data: { user: { id: 'owner-2' } }, error: null }) },
      rpc,
      from: vi.fn(),
    } as unknown as SupabaseClient;
    const repository = new SupabaseCommunityTradingRepositoryV6(client);

    await expect(repository.create({
      communityId: 'community-1',
      postKind: 'offering_card',
      exchangeMode: 'money',
      primaryAssetId: 'card-op01-001-base-en',
      quantity: 1,
      desiredCondition: 'near_mint',
      cashAmountEuros: '10',
    }, [ownedCard()], [ownedCard()], 'owner-1')).rejects.toThrow(/different account/i);
    expect(rpc).not.toHaveBeenCalled();
  });

  it('never allows a German-language card into an offer', async () => {
    const rpc = vi.fn();
    const client = {
      auth: { getUser: vi.fn().mockResolvedValue({ data: { user: { id: 'owner-1' } }, error: null }) },
      rpc,
      from: vi.fn(),
    } as unknown as SupabaseClient;
    const repository = new SupabaseCommunityTradingRepositoryV6(client);

    await expect(repository.create({
      communityId: 'community-1',
      postKind: 'offering_card',
      exchangeMode: 'open',
      primaryAssetId: 'card-op01-001-base-de',
      quantity: 1,
      desiredCondition: 'near_mint',
    }, [ownedCard({ id: 'card-op01-001-base-de', language: 'German' })], [], 'owner-1'))
      .rejects.toThrow(/German/i);
    expect(rpc).not.toHaveBeenCalled();
  });

  it('subscribes to every joined community and removes the channel on cleanup', async () => {
    const filters: unknown[] = [];
    let changeListener: (() => void) | undefined;
    let statusListener: ((status: string, reason?: Error) => void) | undefined;
    const channel = {
      on(_event: string, filter: unknown, listener: () => void) {
        filters.push(filter);
        changeListener = listener;
        return this;
      },
      subscribe(listener?: (status: string, reason?: Error) => void) {
        statusListener = listener;
        listener?.('SUBSCRIBED');
        return this;
      },
    };
    const removeChannel = vi.fn().mockResolvedValue('ok');
    const client = {
      auth: { getUser: vi.fn().mockResolvedValue({ data: { user: { id: 'owner-1' } }, error: null }) },
      channel: vi.fn().mockReturnValue(channel),
      removeChannel,
    } as unknown as SupabaseClient;
    const repository = new SupabaseCommunityTradingRepositoryV6(client);
    const onChange = vi.fn();
    const onFailure = vi.fn();

    const unsubscribe = await repository.subscribe(
      ['5b46755e-4d45-4f8e-a5aa-d9b2ec8cd602'],
      'owner-1',
      onChange,
      onFailure,
    );
    expect(filters).toEqual([expect.objectContaining({
      event: '*',
      schema: 'public',
      table: 'trade_posts',
      filter: 'community_id=in.(5b46755e-4d45-4f8e-a5aa-d9b2ec8cd602)',
    })]);
    expect(onChange).toHaveBeenCalledTimes(1);

    changeListener?.();
    expect(onChange).toHaveBeenCalledTimes(2);
    statusListener?.('CHANNEL_ERROR', new Error('socket lost'));
    expect(onFailure).toHaveBeenCalledWith(expect.objectContaining({
      message: 'Live community trades disconnected: socket lost',
    }));

    unsubscribe();
    await Promise.resolve();
    expect(removeChannel).toHaveBeenCalledWith(channel);
  });

  it('explains the 20-post hourly limit when the database rate limit triggers', async () => {
    const rpc = vi.fn().mockResolvedValue({
      data: null,
      error: { message: 'Trade post rate limit exceeded' },
    });
    const limit = vi.fn().mockResolvedValue({ data: [{ id: 'variant-1' }], error: null });
    const is = vi.fn().mockReturnValue({ limit });
    const contains = vi.fn().mockReturnValue({ is });
    const select = vi.fn().mockReturnValue({ contains });
    const client = {
      auth: { getUser: vi.fn().mockResolvedValue({ data: { user: { id: 'owner-1' } }, error: null }) },
      rpc,
      from: vi.fn().mockReturnValue({ select }),
    } as unknown as SupabaseClient;
    const repository = new SupabaseCommunityTradingRepositoryV6(client);

    await expect(repository.create({
      communityId: 'community-1',
      postKind: 'borrow_card',
      exchangeMode: 'open',
      primaryAssetId: 'card-op01-001-base-en',
      quantity: 1,
      desiredCondition: 'near_mint',
    }, [ownedCard()], [ownedCard()], 'owner-1')).rejects.toThrow(/limit of 20 community posts per hour/i);
  });

  it('resolves catalogAssetId and card metadata when loading community card loans', async () => {
    const queryResult = (data: unknown) => {
      const chain: any = {
        select: () => chain,
        eq: () => chain,
        in: () => chain,
        is: () => chain,
        or: () => chain,
        order: () => chain,
        limit: () => Promise.resolve({ data, error: null }),
        then: (resolve: (val: unknown) => void) => Promise.resolve({ data, error: null }).then(resolve),
      };
      return chain;
    };

    const client = {
      auth: { getUser: vi.fn().mockResolvedValue({ data: { user: { id: 'borrower-1' } }, error: null }) },
      from: vi.fn((table: string) => {
        if (table === 'community_memberships') {
          return queryResult([{ community_id: 'comm-1', user_id: 'borrower-1', role: 'member', status: 'active' }]);
        }
        if (table === 'trade_posts') return queryResult([]);
        if (table === 'community_member_profiles') {
          return queryResult([
            { community_id: 'comm-1', user_id: 'lender-1', username: 'owner_alice', display_name: 'Alice' },
            { community_id: 'comm-1', user_id: 'borrower-1', username: 'borrower_bob', display_name: 'Bob' },
          ]);
        }
        if (table === 'community_card_loans') {
          return queryResult([{
            id: 'loan-1',
            trade_post_id: 'post-1',
            community_id: 'comm-1',
            lender_id: 'lender-1',
            borrower_id: 'borrower-1',
            card_variant_id: 'uuid-variant-99',
            condition: 'near_mint',
            language: 'EN',
            quantity: 1,
            source_collection_item_id: null,
            lent_at: '2026-12-10T10:00:00.000Z',
            lent_value_amount: '22.89',
            lent_value_currency: 'EUR',
            lender_returned_at: null,
            borrower_returned_at: null,
            status: 'active',
            card_variant: {
              external_identifiers: { tcg_harbor_asset_id: 'card-optcg-003530416ed3db58cec0' },
              variant_name: 'Standard',
              language: 'EN',
              image_url: 'https://example.test/mamaragan.jpg',
              card: {
                card_number: 'OP15-078',
                name: 'Mamaragan',
                rarity: 'R',
                image_url: 'https://example.test/mamaragan.jpg',
                card_set: { code: 'OP15-EB04', name: 'Adventure on Kami Island' },
              },
            },
          }]);
        }
        return queryResult([]);
      }),
    } as unknown as SupabaseClient;

    const repository = new SupabaseCommunityTradingRepositoryV6(client);
    const snapshot = await repository.load('borrower-1');

    expect(snapshot.loans).toHaveLength(1);
    expect(snapshot.loans[0]).toMatchObject({
      id: 'loan-1',
      cardVariantId: 'uuid-variant-99',
      catalogAssetId: 'card-optcg-003530416ed3db58cec0',
      cardName: 'Mamaragan',
      cardImageUrl: 'https://example.test/mamaragan.jpg',
      lenderUsername: 'owner_alice',
      borrowerUsername: 'borrower_bob',
      lentValueAmount: 22.89,
    });
  });
});
