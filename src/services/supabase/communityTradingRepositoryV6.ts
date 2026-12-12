import type { RealtimeChannel, SupabaseClient } from '@supabase/supabase-js';
import type { DemoAsset } from '../../data/demo';
import {
  initialsV6,
  parseTradeNotesAndNegotiationV6,
  validateCommunityTradeDraftV6,
  type CardLoanSummary,
  type CommunityTradeDraftV6,
  type CommunityTradeExchangeModeV6,
  type CommunityTradePostKindV6,
  type CommunityTradePostV6,
  type CommunityTradeStatusV6,
  type LendingOfferSummary,
} from '../../domain/communityTradingV6';
import { assertRowsOwnedByV3, requireAuthenticatedOwnerV3 } from './authSessionIsolationV3';

type JsonRecord = Record<string, unknown>;
let communityTradeRealtimeSequenceV7 = 0;

const UUID_V7 = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

function newClientRequestId(): string {
  if (typeof globalThis.crypto?.randomUUID === 'function') return globalThis.crypto.randomUUID();
  return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, (c) => {
    const r = (Math.random() * 16) | 0;
    const v = c === 'x' ? r : (r & 0x3) | 0x8;
    return v.toString(16);
  });
}

export function communityTradeRealtimeFilterV7(communityIds: readonly string[]): string {
  const unique = [...new Set(communityIds)];
  if (unique.length === 0) throw new Error('At least one joined community is required for live trades.');
  if (unique.length > 100) throw new Error('Live trade updates support up to 100 joined communities.');
  if (unique.some((communityId) => !UUID_V7.test(communityId))) {
    throw new Error('A joined community has an invalid identifier.');
  }
  return `community_id=in.(${unique.join(',')})`;
}

interface MembershipRowV6 {
  community_id: string;
  user_id: string;
  role: 'member' | 'moderator';
  status: 'active' | 'suspended' | 'left';
}

interface ProfileRowV6 {
  community_id: string;
  user_id: string;
  username: string;
  display_name: string | null;
}

interface TradeItemRowV6 {
  source_collection_item_id?: string | null;
  quantity: number;
  condition?: string | null;
  desired_condition?: string | null;
  language?: string | null;
  desired_language?: string | null;
  card_variant?: { external_identifiers?: JsonRecord } | { external_identifiers?: JsonRecord }[] | null;
}

interface TradePostRowV6 {
  id: string;
  community_id: string;
  author_id: string;
  post_kind: CommunityTradePostKindV6;
  exchange_mode: CommunityTradeExchangeModeV6;
  cash_amount_cents: number | string | null;
  status: CommunityTradeStatusV6;
  notes: string | null;
  created_at: string;
  offered_items?: TradeItemRowV6[] | TradeItemRowV6 | null;
  wanted_items?: TradeItemRowV6[] | TradeItemRowV6 | null;
}

export interface CommunityMembershipV6 {
  readonly communityId: string;
  readonly role: 'member' | 'moderator';
}

export interface CommunityTradingSnapshotV6 {
  readonly ownerId: string;
  readonly memberships: CommunityMembershipV6[];
  readonly posts: CommunityTradePostV6[];
  readonly loans: CardLoanSummary[];
}

function rowsV6<T>(value: T[] | T | null | undefined): T[] {
  if (Array.isArray(value)) return value;
  return value ? [value] : [];
}

function relationV6<T>(value: T | T[] | null | undefined): T | null {
  if (Array.isArray(value)) return value[0] ?? null;
  return value ?? null;
}

function externalAssetIdV6(item: Pick<TradeItemRowV6, 'card_variant'> | undefined): string | null {
  const variant = relationV6(item?.card_variant);
  const identifiers = variant?.external_identifiers;
  if (!identifiers) return null;
  const value = identifiers.tcg_harbor_asset_id
    ?? identifiers.tcgHarborAssetId
    ?? identifiers.source_asset_id;
  return typeof value === 'string' && value.length > 0 ? value : null;
}

function databaseErrorV6(operation: string, error: unknown): Error {
  if (error && typeof error === 'object' && 'message' in error) {
    const message = (error as { message?: unknown }).message;
    if (typeof message === 'string' && message.trim()) {
      if (message.includes('Trade post rate limit exceeded')) {
        return new Error(`${operation}: You have reached the limit of 20 community posts per hour. Please wait before posting again.`);
      }
      return new Error(`${operation}: ${message}`);
    }
  }
  return new Error(`${operation}: the database request failed.`);
}

function languageCodeV6(language: string): string {
  const normalized = language.trim().toLocaleLowerCase('en-US');
  const codes: Record<string, string> = {
    english: 'EN',
    german: 'DE',
    french: 'FR',
    italian: 'IT',
    spanish: 'ES',
    portuguese: 'PT',
    japanese: 'JP',
    korean: 'KR',
    chinese: 'ZH',
  };
  return codes[normalized] ?? language.toUpperCase();
}

function safeCardAssetV6(asset: DemoAsset | undefined, context: string): DemoAsset {
  if (!asset || asset.kind !== 'card') throw new Error(`${context} must be a card printing.`);
  if (languageCodeV6(asset.language) === 'DE') {
    throw new Error('German One Piece card versions are not supported.');
  }
  return asset;
}

function catalogIdentityV6(asset: DemoAsset): string {
  return asset.catalogId ?? asset.id;
}

const TRADE_POST_SELECT_V6 = `
  id, community_id, author_id, post_kind, exchange_mode, cash_amount_cents,
  status, notes, created_at,
  offered_items:trade_post_offered_items(
    source_collection_item_id, quantity, condition, language,
    card_variant:card_variants!trade_post_offered_items_card_variant_id_fkey(
      external_identifiers
    )
  ),
  wanted_items:trade_post_wanted_items(
    quantity, desired_condition, desired_language,
    card_variant:card_variants!trade_post_wanted_items_card_variant_id_fkey(
      external_identifiers
    )
  )
`;

export class SupabaseCommunityTradingRepositoryV6 {
  constructor(private readonly client: SupabaseClient) {}

  async load(expectedOwnerId: string): Promise<CommunityTradingSnapshotV6> {
    await requireAuthenticatedOwnerV3(this.client, expectedOwnerId, 'Load communities and trades');
    const membershipResult = await this.client
      .from('community_memberships')
      .select('community_id,user_id,role,status')
      .eq('user_id', expectedOwnerId)
      .eq('status', 'active')
      .order('joined_at', { ascending: true });
    if (membershipResult.error) throw databaseErrorV6('Load community memberships', membershipResult.error);
    const membershipRows = (membershipResult.data ?? []) as MembershipRowV6[];
    assertRowsOwnedByV3(membershipRows, expectedOwnerId, 'Load community memberships', 'user_id');
    const memberships = membershipRows.map((row) => ({
      communityId: row.community_id,
      role: row.role,
    }));
    const communityIds = memberships.map((membership) => membership.communityId);
    if (communityIds.length === 0) return { ownerId: expectedOwnerId, memberships, posts: [], loans: [] };

    const [postsResult, profilesResult] = await Promise.all([
      this.client
        .from('trade_posts')
        .select(TRADE_POST_SELECT_V6)
        .in('community_id', communityIds)
        .is('deleted_at', null)
        .order('created_at', { ascending: false })
        .limit(1_000),
      this.client
        .from('community_member_profiles')
        .select('community_id,user_id,username,display_name')
        .in('community_id', communityIds)
        .limit(1_000),
    ]);
    if (postsResult.error) throw databaseErrorV6('Load community trade posts', postsResult.error);
    if (profilesResult.error) throw databaseErrorV6('Load community member names', profilesResult.error);

    const profileByCommunityAndUserId = new Map<string, { username?: string; displayName?: string | null }>();
    const profileByUserId = new Map<string, { username?: string; displayName?: string | null }>();

    for (const row of ((profilesResult.data ?? []) as ProfileRowV6[])) {
      const info = {
        username: row.username?.trim(),
        displayName: row.display_name?.trim() || null,
      };
      profileByCommunityAndUserId.set(`${row.community_id}:${row.user_id}`, info);
      if (!profileByUserId.has(row.user_id)) {
        profileByUserId.set(row.user_id, info);
      }
    }

    const tradePostRows = (postsResult.data ?? []) as unknown as TradePostRowV6[];
    const [offersResult, loansResult] = await Promise.all([
      tradePostRows.length > 0
        ? this.client
            .from('community_card_lending_offers')
            .select('id,trade_post_id,lender_id,lender_collection_item_id,status,created_at')
            .in('trade_post_id', tradePostRows.map((r) => r.id))
            .order('created_at', { ascending: true })
        : Promise.resolve({ data: [], error: null }),
      this.client
        .from('community_card_loans')
        .select(`
          id,trade_post_id,community_id,lender_id,borrower_id,card_variant_id,
          condition,language,quantity,source_collection_item_id,lent_at,
          lent_value_amount,lent_value_currency,lender_returned_at,borrower_returned_at,
          return_note,last_return_decision,last_return_decision_at,status,
          card_variant:card_variants!community_card_loans_card_variant_id_fkey(
            external_identifiers,
            variant_name,
            language,
            image_url,
            card:cards!card_variants_card_id_fkey(
              card_number,
              name,
              rarity,
              image_url,
              card_set:card_sets!cards_set_game_fk(
                code,
                name
              )
            )
          )
        `)
        .or(`lender_id.eq.${expectedOwnerId},borrower_id.eq.${expectedOwnerId}`)
        .order('created_at', { ascending: false }),
    ]);
    if (loansResult.error) throw databaseErrorV6('Load community card loans', loansResult.error);

    const offerLenderIds = (offersResult.data ?? []).map((o: { lender_id: string }) => o.lender_id);
    const loanParticipantIds = (loansResult.data ?? []).flatMap((l: { lender_id: string; borrower_id: string }) => [l.lender_id, l.borrower_id]);
    const authorIds = Array.from(new Set([
      ...tradePostRows.map((row) => row.author_id),
      ...offerLenderIds,
      ...loanParticipantIds,
    ].filter(Boolean)));
    const missingAuthorIds = authorIds.filter((id) => !profileByUserId.has(id));
    if (missingAuthorIds.length > 0) {
      const userProfilesResult = await this.client
        .from('user_profiles')
        .select('user_id,username,display_name')
        .in('user_id', missingAuthorIds);
      if (!userProfilesResult.error && userProfilesResult.data) {
        for (const row of userProfilesResult.data as { user_id: string; username?: string; display_name?: string | null }[]) {
          profileByUserId.set(row.user_id, {
            username: row.username?.trim(),
            displayName: row.display_name?.trim() || null,
          });
        }
      }
    }

    const offersByPostId = new Map<string, LendingOfferSummary[]>();
    if (!offersResult.error && offersResult.data) {
      for (const row of (offersResult.data as { id: string; trade_post_id: string; lender_id: string; lender_collection_item_id?: string | null; status: LendingOfferSummary['status']; created_at: string }[])) {
        const profile = profileByUserId.get(row.lender_id);
        const lenderUsername = profile?.username || undefined;
        const lenderName = lenderUsername || profile?.displayName || 'Community Member';
        const list = offersByPostId.get(row.trade_post_id) ?? [];
        list.push({
          id: row.id,
          tradePostId: row.trade_post_id,
          lenderId: row.lender_id,
          lenderName,
          lenderUsername,
          lenderCollectionItemId: row.lender_collection_item_id ?? undefined,
          status: row.status,
          createdAt: row.created_at,
        });
        offersByPostId.set(row.trade_post_id, list);
      }
    }

    const posts = tradePostRows.map((row) => {
      const offered = rowsV6(row.offered_items)[0];
      const wanted = rowsV6(row.wanted_items)[0];
      const primary = row.post_kind === 'offering_card' ? offered : wanted;
      const specific = row.exchange_mode === 'specific_card'
        ? row.post_kind === 'offering_card' ? wanted : offered
        : undefined;
      const primaryAssetId = externalAssetIdV6(primary);
      if (!primaryAssetId) {
        throw new Error('A community trade post is missing its verified card catalog mapping.');
      }
      const profile = profileByCommunityAndUserId.get(`${row.community_id}:${row.author_id}`)
        ?? profileByUserId.get(row.author_id);
      const authorUsername = profile?.username || undefined;
      const authorName = authorUsername || profile?.displayName || 'Trader';
      const parsedNotes = parseTradeNotesAndNegotiationV6(row.notes);
      return {
        id: row.id,
        communityId: row.community_id,
        authorId: row.author_id,
        authorName,
        authorUsername,
        authorInitials: initialsV6(authorName),
        postKind: row.post_kind,
        exchangeMode: row.exchange_mode,
        cashAmountCents: row.cash_amount_cents === null ? null : Number(row.cash_amount_cents),
        primaryAssetId,
        specificAssetId: externalAssetIdV6(specific),
        offeredCollectionItemId: row.author_id === expectedOwnerId
          ? offered?.source_collection_item_id ?? null
          : null,
        offeredQuantity: Number(offered?.quantity ?? 0),
        quantity: Number(primary?.quantity ?? 1),
        condition: String(primary?.condition ?? primary?.desired_condition ?? 'near_mint'),
        language: String(primary?.language ?? primary?.desired_language ?? ''),
        notes: parsedNotes.notes,
        allowNegotiation: parsedNotes.allowNegotiation,
        status: row.status,
        createdAt: row.created_at,
        own: row.author_id === expectedOwnerId,
        lendingOffers: offersByPostId.get(row.id) ?? [],
      } satisfies CommunityTradePostV6;
    });

    const loans: CardLoanSummary[] = [];
    if (!loansResult.error && loansResult.data) {
      for (const row of (loansResult.data as any[])) {
        const isLender = row.lender_id === expectedOwnerId;
        const otherPartyId = isLender ? row.borrower_id : row.lender_id;
        const otherProfile = profileByCommunityAndUserId.get(`${row.community_id}:${otherPartyId}`)
          ?? profileByUserId.get(otherPartyId);
        const otherPartyUsername = otherProfile?.username || undefined;
        const otherPartyName = otherPartyUsername || otherProfile?.displayName || 'Community Member';
        const myProfile = profileByCommunityAndUserId.get(`${row.community_id}:${expectedOwnerId}`)
          ?? profileByUserId.get(expectedOwnerId);
        const lenderProfile = profileByCommunityAndUserId.get(`${row.community_id}:${row.lender_id}`)
          ?? profileByUserId.get(row.lender_id);
        const borrowerProfile = profileByCommunityAndUserId.get(`${row.community_id}:${row.borrower_id}`)
          ?? profileByUserId.get(row.borrower_id);
        const variant = relationV6(row.card_variant);
        const card = relationV6(variant?.card);
        const cardSet = relationV6(card?.card_set);
        const catalogAssetId = externalAssetIdV6({ card_variant: row.card_variant }) ?? undefined;
        const myName = myProfile?.username || myProfile?.displayName || 'You';
        const lenderUsername = lenderProfile?.username || undefined;
        const borrowerUsername = borrowerProfile?.username || undefined;

        loans.push({
          id: row.id,
          tradePostId: row.trade_post_id ?? undefined,
          communityId: row.community_id,
          lenderId: row.lender_id,
          lenderName: isLender ? myName : (lenderUsername || lenderProfile?.displayName || otherPartyName),
          lenderUsername: isLender ? myProfile?.username : lenderUsername,
          borrowerId: row.borrower_id,
          borrowerName: isLender ? (borrowerUsername || borrowerProfile?.displayName || otherPartyName) : myName,
          borrowerUsername: isLender ? borrowerUsername : myProfile?.username,
          cardVariantId: row.card_variant_id,
          catalogAssetId,
          sourceCollectionItemId: row.source_collection_item_id ?? undefined,
          condition: typeof row.condition === 'string' ? row.condition : undefined,
          language: typeof (variant?.language ?? row.language) === 'string' ? (variant?.language ?? row.language) : undefined,
          quantity: Number(row.quantity) || 1,
          cardName: typeof card?.name === 'string' ? card.name : undefined,
          cardNumber: typeof card?.card_number === 'string' ? card.card_number : undefined,
          cardSetName: typeof cardSet?.name === 'string' ? cardSet.name : undefined,
          cardSetCode: typeof cardSet?.code === 'string' ? cardSet.code : undefined,
          cardRarity: typeof card?.rarity === 'string' ? card.rarity : undefined,
          cardVariantName: typeof variant?.variant_name === 'string' ? variant.variant_name : undefined,
          cardImageUrl: (typeof variant?.image_url === 'string' && variant.image_url)
            || (typeof card?.image_url === 'string' && card.image_url)
            || undefined,
          role: isLender ? 'lender' : 'borrower',
          otherPartyId,
          otherPartyName,
          otherPartyUsername,
          lentAt: row.lent_at,
          lentValueAmount: Number(row.lent_value_amount) || 0,
          lentValueCurrency: row.lent_value_currency || 'EUR',
          lenderReturned: Boolean(row.lender_returned_at),
          borrowerReturned: Boolean(row.borrower_returned_at),
          returnNote: typeof row.return_note === 'string' && row.return_note.trim()
            ? row.return_note.trim()
            : undefined,
          lastReturnDecision: row.last_return_decision === 'confirmed' || row.last_return_decision === 'denied'
            ? row.last_return_decision
            : undefined,
          lastReturnDecisionAt: typeof row.last_return_decision_at === 'string'
            ? row.last_return_decision_at
            : undefined,
          status: row.status,
        });
      }
    }

    return { ownerId: expectedOwnerId, memberships, posts, loans };
  }

  async joinOpen(communityId: string, expectedOwnerId: string): Promise<'joined' | 'rejoined' | 'already_member'> {
    await requireAuthenticatedOwnerV3(this.client, expectedOwnerId, 'Join open community');
    const { data, error } = await this.client.rpc('join_open_community_v6', {
      p_community_id: communityId,
    });
    if (error) throw databaseErrorV6('Join open community', error);
    const row = rowsV6(data as { outcome?: unknown }[] | { outcome?: unknown } | null)[0];
    if (row?.outcome === 'joined' || row?.outcome === 'rejoined' || row?.outcome === 'already_member') {
      return row.outcome;
    }
    throw new Error('Join open community: the database returned an unexpected result.');
  }

  async create(
    draft: CommunityTradeDraftV6,
    collectionAssets: readonly DemoAsset[],
    catalogAssets: readonly DemoAsset[],
    expectedOwnerId: string,
  ): Promise<string> {
    await requireAuthenticatedOwnerV3(this.client, expectedOwnerId, 'Create community trade post');
    const normalized = validateCommunityTradeDraftV6(draft);
    const collectionById = new Map(collectionAssets.map((asset) => [asset.id, asset]));
    const catalogById = new Map(catalogAssets.map((asset) => [asset.id, asset]));
    let primaryCollectionItemId: string | null = null;
    let primaryCardVariantId: string | null = null;
    let specificCollectionItemId: string | null = null;
    let specificCardVariantId: string | null = null;

    if (draft.postKind === 'offering_card') {
      const primary = safeCardAssetV6(collectionById.get(draft.primaryAssetId), 'The offered collection item');
      if (!primary.collectionItemId) throw new Error('The offered card is missing its account record. Refresh the collection.');
      if (draft.quantity > primary.quantity) throw new Error('The offered quantity exceeds the quantity in your collection.');
      primaryCollectionItemId = primary.collectionItemId;
      if (draft.exchangeMode === 'specific_card') {
        const specific = safeCardAssetV6(catalogById.get(draft.specificAssetId ?? ''), 'The wanted card');
        specificCardVariantId = await this.resolveVariantId(catalogIdentityV6(specific));
      }
    } else {
      const primary = safeCardAssetV6(catalogById.get(draft.primaryAssetId), 'The wanted card');
      primaryCardVariantId = await this.resolveVariantId(catalogIdentityV6(primary));
      if (draft.exchangeMode === 'specific_card') {
        const specific = safeCardAssetV6(collectionById.get(draft.specificAssetId ?? ''), 'The offered return card');
        if (!specific.collectionItemId) throw new Error('The offered return card is missing its account record. Refresh the collection.');
        specificCollectionItemId = specific.collectionItemId;
      }
    }

    const { data, error } = await this.client.rpc('create_community_trade_post_v6', {
      p_community_id: draft.communityId,
      p_post_kind: draft.postKind,
      p_exchange_mode: draft.exchangeMode,
      p_primary_collection_item_id: primaryCollectionItemId,
      p_primary_card_variant_id: primaryCardVariantId,
      p_specific_collection_item_id: specificCollectionItemId,
      p_specific_card_variant_id: specificCardVariantId,
      p_quantity: draft.quantity,
      p_desired_condition: draft.desiredCondition,
      p_cash_amount_cents: normalized.cashAmountCents,
      p_notes: normalized.notes,
      p_client_request_id: newClientRequestId(),
    });
    if (error) throw databaseErrorV6('Create community trade post', error);
    if (typeof data !== 'string' || !data) {
      throw new Error('Create community trade post: the database returned no post identifier.');
    }
    return data;
  }

  async setStatus(
    tradePostId: string,
    status: CommunityTradeStatusV6,
    expectedOwnerId: string,
  ): Promise<void> {
    await requireAuthenticatedOwnerV3(this.client, expectedOwnerId, 'Update community trade post');
    const { error } = await this.client.rpc('set_community_trade_post_status_v6', {
      p_trade_post_id: tradePostId,
      p_status: status,
    });
    if (error) throw databaseErrorV6('Update community trade post', error);
  }

  async offerToLend(
    tradePostId: string,
    collectionItemId: string | undefined,
    expectedOwnerId: string,
  ): Promise<string> {
    await requireAuthenticatedOwnerV3(this.client, expectedOwnerId, 'Offer to lend card');
    const { data, error } = await this.client.rpc('offer_to_lend_card_v1', {
      p_trade_post_id: tradePostId,
      p_collection_item_id: collectionItemId || null,
    });
    if (error) throw databaseErrorV6('Offer to lend card', error);
    return typeof data === 'string' ? data : '';
  }

  async acceptLendingOffer(
    offerId: string,
    lentValueAmount: number | undefined,
    expectedOwnerId: string,
  ): Promise<string> {
    await requireAuthenticatedOwnerV3(this.client, expectedOwnerId, 'Accept lending offer');
    const { data, error } = await this.client.rpc('accept_lending_offer_v1', {
      p_offer_id: offerId,
      p_lent_value_amount: lentValueAmount ?? 0,
    });
    if (error) throw databaseErrorV6('Accept lending offer', error);
    return typeof data === 'string' ? data : '';
  }

  async confirmCardReturn(
    loanId: string,
    expectedOwnerId: string,
    note?: string,
  ): Promise<'fully_returned' | 'partially_returned'> {
    await requireAuthenticatedOwnerV3(this.client, expectedOwnerId, 'Confirm card return');
    const trimmedNote = note?.trim() || null;
    const { data, error } = await this.client.rpc('confirm_card_return_v1', {
      p_loan_id: loanId,
      p_note: trimmedNote,
    });
    if (error) throw databaseErrorV6('Confirm card return', error);
    return data === 'fully_returned' ? 'fully_returned' : 'partially_returned';
  }

  async denyCardReturn(
    loanId: string,
    expectedOwnerId: string,
    note?: string,
  ): Promise<void> {
    await requireAuthenticatedOwnerV3(this.client, expectedOwnerId, 'Deny card return');
    const trimmedNote = note?.trim() || null;
    const { error } = await this.client.rpc('deny_card_return_v1', {
      p_loan_id: loanId,
      p_note: trimmedNote,
    });
    if (error) throw databaseErrorV6('Deny card return', error);
  }

  async subscribe(
    communityIds: readonly string[],
    expectedOwnerId: string,
    onChange: () => void,
    onFailure: (reason: Error) => void = () => undefined,
  ): Promise<() => void> {
    await requireAuthenticatedOwnerV3(this.client, expectedOwnerId, 'Subscribe to community trades');
    const filter = communityTradeRealtimeFilterV7(communityIds);
    const channel = this.client
      .channel(`community-trades-v7:${expectedOwnerId}:${++communityTradeRealtimeSequenceV7}`)
      .on('postgres_changes', {
        event: '*',
        schema: 'public',
        table: 'trade_posts',
        filter,
      }, onChange)
      .subscribe((status, reason) => {
        // Reload once subscribed to close the gap between the initial load and
        // the Realtime stream becoming active.
        if (status === 'SUBSCRIBED') onChange();
        if (status === 'CHANNEL_ERROR' || status === 'TIMED_OUT' || status === 'CLOSED') {
          onFailure(new Error(
            reason?.message
              ? `Live community trades disconnected: ${reason.message}`
              : `Live community trades disconnected (${status.toLowerCase().replace('_', ' ')}).`,
          ));
        }
      });

    return () => {
      void this.removeChannel(channel);
    };
  }

  private async resolveVariantId(assetId: string): Promise<string> {
    const { data, error } = await this.client
      .from('card_variants')
      .select('id')
      .contains('external_identifiers', { tcg_harbor_asset_id: assetId })
      .is('archived_at', null)
      .limit(2);
    if (error) throw databaseErrorV6('Resolve card printing', error);
    const rows = (data ?? []) as { id?: unknown }[];
    if (rows.length !== 1 || typeof rows[0]?.id !== 'string') {
      throw new Error('The selected card printing does not have one verified database mapping.');
    }
    return rows[0].id;
  }

  private async removeChannel(channel: RealtimeChannel): Promise<void> {
    await this.client.removeChannel(channel);
  }
}
