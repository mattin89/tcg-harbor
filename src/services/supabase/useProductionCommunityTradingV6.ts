import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { DemoAsset } from '../../data/demo';
import {
  type CardLoanSummary,
  type CommunityTradeDraftV6,
  type CommunityTradePostV6,
  type CommunityTradeStatusV6,
  type LendingOfferSummary,
} from '../../domain/communityTradingV6';
import {
  confirmLoanReturn,
  denyLoanReturn,
  loadLocalLoans,
  saveLocalLoans,
} from '../../domain/cardLoansManager';
import { getSupabaseClient } from './client';
import {
  SupabaseCommunityTradingRepositoryV6,
  type CommunityMembershipV6,
} from './communityTradingRepositoryV6';

export interface ProductionCommunityTradingRuntimeV6 {
  readonly memberships: readonly CommunityMembershipV6[];
  readonly posts: readonly CommunityTradePostV6[];
  readonly loans: readonly CardLoanSummary[];
  readonly loading: boolean;
  readonly mutating: boolean;
  readonly error: string | null;
  readonly isMember: (communityId: string | null | undefined) => boolean;
  readonly refresh: () => Promise<void>;
  readonly joinOpen: (communityId: string) => Promise<'joined' | 'rejoined' | 'already_member'>;
  readonly create: (
    draft: CommunityTradeDraftV6,
    collectionAssets: readonly DemoAsset[],
    catalogAssets: readonly DemoAsset[],
  ) => Promise<void>;
  readonly setStatus: (tradePostId: string, status: CommunityTradeStatusV6) => Promise<void>;
  readonly offerToLend: (tradePostId: string, collectionItemId?: string) => Promise<void>;
  readonly acceptLendingOffer: (offerId: string, tradePostId: string, lentValueAmount?: number) => Promise<void>;
  readonly confirmCardReturn: (loanId: string, note?: string) => Promise<'fully_returned' | 'partially_returned'>;
  readonly denyCardReturn: (loanId: string, note?: string) => Promise<void>;
  readonly clearError: () => void;
}

export function useProductionCommunityTradingV6(
  enabled: boolean,
  ownerId?: string,
): ProductionCommunityTradingRuntimeV6 {
  const client = useMemo(() => getSupabaseClient(), []);
  const repository = useMemo(
    () => client ? new SupabaseCommunityTradingRepositoryV6(client) : null,
    [client],
  );
  const [memberships, setMemberships] = useState<CommunityMembershipV6[]>([]);
  const [posts, setPosts] = useState<CommunityTradePostV6[]>([]);
  const [loans, setLoans] = useState<CardLoanSummary[]>(() => loadLocalLoans());
  const [loading, setLoading] = useState(Boolean(enabled && ownerId));
  const [mutating, setMutating] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [loadedOwnerId, setLoadedOwnerId] = useState<string | null>(null);
  const activeOwnerRef = useRef<string | null>(enabled ? ownerId ?? null : null);
  const requestVersionRef = useRef(0);
  const mutationInFlightRef = useRef(false);
  activeOwnerRef.current = enabled ? ownerId ?? null : null;

  const load = useCallback(async (throwOnError: boolean, quiet = false) => {
    const expectedOwnerId = enabled ? ownerId ?? null : null;
    const version = ++requestVersionRef.current;
    const current = () => (
      requestVersionRef.current === version
      && activeOwnerRef.current === expectedOwnerId
    );
    if (!expectedOwnerId) {
      if (current()) {
        setMemberships([]);
        setPosts([]);
        setLoans(loadLocalLoans());
        setLoadedOwnerId(null);
        setLoading(false);
      }
      return;
    }
    if (!repository) {
      const message = 'The production community service is not configured.';
      if (current()) {
        setMemberships([]);
        setPosts([]);
        setLoans(loadLocalLoans());
        setLoadedOwnerId(null);
        setError(message);
        setLoading(false);
      }
      if (throwOnError) throw new Error(message);
      return;
    }
    if (current() && !quiet) {
      setLoading(true);
      setError(null);
    }
    try {
      const snapshot = await repository.load(expectedOwnerId);
      if (current()) {
        if (snapshot.ownerId !== expectedOwnerId) {
          throw new Error('The community response belongs to a different account. No data was displayed.');
        }
        setMemberships(snapshot.memberships);
        setPosts(snapshot.posts);
        setLoans(snapshot.loans);
        setLoadedOwnerId(expectedOwnerId);
      }
    } catch (reason) {
      const message = reason instanceof Error ? reason.message : 'Communities could not be loaded.';
      if (current()) {
        if (!quiet) {
          setMemberships([]);
          setPosts([]);
          setLoans(loadLocalLoans());
          setLoadedOwnerId(null);
          setError(message);
        }
      }
      if (throwOnError) throw new Error(message);
    } finally {
      if (current()) setLoading(false);
    }
  }, [enabled, ownerId, repository]);

  const refresh = useCallback(async () => {
    await load(false);
  }, [load]);

  useEffect(() => {
    requestVersionRef.current += 1;
    setMemberships([]);
    setPosts([]);
    setLoadedOwnerId(null);
    setError(null);
    setLoading(Boolean(enabled && ownerId));
    void refresh();
    return () => {
      requestVersionRef.current += 1;
    };
  }, [refresh]);

  const mutate = useCallback(async <T,>(
    operation: (expectedOwnerId: string) => Promise<T>,
  ): Promise<T> => {
    const mutationOwnerId = activeOwnerRef.current;
    if (!mutationOwnerId) throw new Error('A signed-in account is required.');
    if (mutationInFlightRef.current) throw new Error('Another community change is still being saved.');
    mutationInFlightRef.current = true;
    setMutating(true);
    setError(null);
    let saved = false;
    try {
      const result = await operation(mutationOwnerId);
      saved = true;
      if (activeOwnerRef.current === mutationOwnerId) await load(true);
      return result;
    } catch (reason) {
      const message = reason instanceof Error ? reason.message : 'The community change could not be saved.';
      // Keep the loaded trade board visible when a write validation or rate-limit
      // fails; callers display that error inline or via toast.
      if (saved && activeOwnerRef.current === mutationOwnerId) setError(message);
      throw new Error(message);
    } finally {
      mutationInFlightRef.current = false;
      setMutating(false);
    }
  }, [load]);

  const joinOpen = useCallback(async (communityId: string) => {
    if (!repository) throw new Error('The production community service is not configured.');
    return mutate((expectedOwnerId) => repository.joinOpen(communityId, expectedOwnerId));
  }, [mutate, repository]);

  const create = useCallback(async (
    draft: CommunityTradeDraftV6,
    collectionAssets: readonly DemoAsset[],
    allCatalogAssets: readonly DemoAsset[],
  ) => {
    if (!repository) throw new Error('The production community service is not configured.');
    await mutate((expectedOwnerId) => repository.create(
      draft,
      collectionAssets,
      allCatalogAssets,
      expectedOwnerId,
    ));
  }, [mutate, repository]);

  const setStatus = useCallback(async (
    tradePostId: string,
    status: CommunityTradeStatusV6,
  ) => {
    if (!repository) throw new Error('The production community service is not configured.');
    await mutate((expectedOwnerId) => repository.setStatus(tradePostId, status, expectedOwnerId));
  }, [mutate, repository]);

  const offerToLend = useCallback(async (
    tradePostId: string,
    collectionItemId?: string,
  ) => {
    if (repository && enabled && ownerId) {
      await mutate((expectedOwnerId) => repository.offerToLend(tradePostId, collectionItemId, expectedOwnerId));
    } else {
      setPosts((prev) => prev.map((post) => {
        if (post.id !== tradePostId) return post;
        const currentOffers = post.lendingOffers ?? [];
        const myOffer: LendingOfferSummary = {
          id: `offer-${Date.now()}`,
          tradePostId,
          lenderId: ownerId ?? 'demo-user',
          lenderName: 'You',
          lenderUsername: 'you',
          lenderCollectionItemId: collectionItemId,
          status: 'offered',
          createdAt: new Date().toISOString(),
        };
        return {
          ...post,
          lendingOffers: [...currentOffers.filter((o) => o.lenderId !== (ownerId ?? 'demo-user')), myOffer],
        };
      }));
    }
  }, [enabled, mutate, ownerId, repository]);

  const acceptLendingOffer = useCallback(async (
    offerId: string,
    tradePostId: string,
    lentValueAmount?: number,
  ) => {
    if (repository && enabled && ownerId) {
      await mutate((expectedOwnerId) => repository.acceptLendingOffer(offerId, lentValueAmount, expectedOwnerId));
    } else {
      setPosts((prev) => prev.map((post) => {
        if (post.id !== tradePostId) return post;
        return {
          ...post,
          status: 'completed',
          lendingOffers: (post.lendingOffers ?? []).map((o) => ({
            ...o,
            status: o.id === offerId ? 'accepted' : 'declined',
          })),
        };
      }));
    }
  }, [enabled, mutate, ownerId, repository]);

  const confirmCardReturn = useCallback(async (
    loanId: string,
    note?: string,
  ): Promise<'fully_returned' | 'partially_returned'> => {
    if (repository && enabled && ownerId) {
      return mutate((expectedOwnerId) => repository.confirmCardReturn(loanId, expectedOwnerId, note));
    }
    let outcome: 'fully_returned' | 'partially_returned' = 'partially_returned';
    setLoans((prev) => {
      const next = prev.map((loan) => {
        if (loan.id !== loanId) return loan;
        const res = confirmLoanReturn(loan, ownerId ?? 'demo-user', note);
        if (res.isFullyReturned) outcome = 'fully_returned';
        return res.updatedLoan;
      });
      saveLocalLoans(next);
      return next;
    });
    return outcome;
  }, [enabled, mutate, ownerId, repository]);

  const denyCardReturn = useCallback(async (
    loanId: string,
    note?: string,
  ): Promise<void> => {
    if (repository && enabled && ownerId) {
      await mutate((expectedOwnerId) => repository.denyCardReturn(loanId, expectedOwnerId, note));
      return;
    }
    setLoans((prev) => {
      const next = prev.map((loan) => (
        loan.id === loanId ? denyLoanReturn(loan, ownerId ?? 'demo-user', note) : loan
      ));
      saveLocalLoans(next);
      return next;
    });
  }, [enabled, mutate, ownerId, repository]);

  const ownerReady = Boolean(enabled && ownerId && loadedOwnerId === ownerId);
  const visibleMemberships = ownerReady ? memberships : [];
  const membershipIds = new Set(visibleMemberships.map((membership) => membership.communityId));
  const communitySubscriptionKey = [...membershipIds].sort().join(',');

  useEffect(() => {
    if (!repository || !ownerReady || !ownerId || !communitySubscriptionKey) return undefined;
    const communityIds = communitySubscriptionKey.split(',');
    let disposed = false;
    let unsubscribe: (() => void) | undefined;
    let refreshTimer: ReturnType<typeof globalThis.setTimeout> | undefined;

    const refreshSharedFeed = () => {
      if (disposed) return;
      if (refreshTimer !== undefined) globalThis.clearTimeout(refreshTimer);
      refreshTimer = globalThis.setTimeout(() => {
        if (!disposed) void load(false, true);
      }, 120);
    };
    const refreshWhenVisible = () => {
      if (typeof document === 'undefined' || document.visibilityState === 'visible') {
        refreshSharedFeed();
      }
    };
    const pollTimer = globalThis.setInterval(refreshWhenVisible, 15_000);
    if (typeof window !== 'undefined') window.addEventListener('focus', refreshSharedFeed);
    if (typeof document !== 'undefined') document.addEventListener('visibilitychange', refreshWhenVisible);

    void repository.subscribe(
      communityIds,
      ownerId,
      refreshSharedFeed,
      refreshSharedFeed,
    ).then((cleanup) => {
      if (disposed) cleanup();
      else unsubscribe = cleanup;
    }).catch(refreshSharedFeed);

    return () => {
      disposed = true;
      if (refreshTimer !== undefined) globalThis.clearTimeout(refreshTimer);
      globalThis.clearInterval(pollTimer);
      if (typeof window !== 'undefined') window.removeEventListener('focus', refreshSharedFeed);
      if (typeof document !== 'undefined') document.removeEventListener('visibilitychange', refreshWhenVisible);
      unsubscribe?.();
    };
  }, [communitySubscriptionKey, load, ownerId, ownerReady, repository]);

  return {
    memberships: visibleMemberships,
    posts: ownerReady ? posts : [],
    loans,
    loading: loading || Boolean(enabled && ownerId && loadedOwnerId !== ownerId),
    mutating,
    error,
    isMember: (communityId) => Boolean(communityId && membershipIds.has(communityId)),
    refresh,
    joinOpen,
    create,
    setStatus,
    offerToLend,
    acceptLendingOffer,
    confirmCardReturn,
    denyCardReturn,
    clearError: () => setError(null),
  };
}
