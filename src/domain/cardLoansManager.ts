import type { DemoAsset } from '../data/demo';
import type { CardLoanSummary, CommunityTradePostV6, LendingOfferSummary } from './communityTradingV6';

export const LOCAL_CARD_LOANS_KEY = 'tcg-harbor-card-loans-v1';

export function createLoanFromOffer(params: {
  readonly tradePost: CommunityTradePostV6;
  readonly offer: LendingOfferSummary;
  readonly lenderAsset: DemoAsset;
  readonly borrowerId: string;
  readonly borrowerName: string;
  readonly borrowerUsername?: string;
  readonly lentAt?: string;
  readonly lentValueAmount: number;
}): CardLoanSummary {
  const lentAt = params.lentAt ?? new Date().toISOString();
  const id = typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
    ? `loan-${crypto.randomUUID()}`
    : `loan-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;

  return {
    id,
    tradePostId: params.tradePost.id,
    communityId: params.tradePost.communityId,
    lenderId: params.offer.lenderId,
    lenderName: params.offer.lenderName,
    lenderUsername: params.offer.lenderUsername,
    borrowerId: params.borrowerId,
    borrowerName: params.borrowerName,
    borrowerUsername: params.borrowerUsername,
    cardVariantId: params.lenderAsset.id,
    sourceCollectionItemId: params.lenderAsset.collectionItemId,
    role: 'lender',
    otherPartyId: params.borrowerId,
    otherPartyName: params.borrowerName,
    otherPartyUsername: params.borrowerUsername,
    lentAt,
    lentValueAmount: params.lentValueAmount,
    lentValueCurrency: 'EUR',
    lenderReturned: false,
    borrowerReturned: false,
    status: 'active',
  };
}

export function markAssetAsLent(asset: DemoAsset, loan: CardLoanSummary): DemoAsset {
  return {
    ...asset,
    loan: {
      ...loan,
      role: 'lender',
      otherPartyId: loan.borrowerId,
      otherPartyName: loan.borrowerName,
      otherPartyUsername: loan.borrowerUsername,
    },
  };
}

function humanizeLoanCondition(value: string | undefined, fallback: string): string {
  if (!value?.trim()) return fallback;
  const trimmed = value.trim();
  if (!trimmed.includes('_')) return trimmed;
  return trimmed
    .split('_')
    .filter(Boolean)
    .map((part) => `${part.slice(0, 1).toUpperCase()}${part.slice(1).toLocaleLowerCase('en-US')}`)
    .join(' ');
}

function humanizeLoanLanguage(value: string | undefined, fallback: string): string {
  if (!value?.trim()) return fallback;
  const names: Record<string, string> = {
    EN: 'English',
    DE: 'German',
    FR: 'French',
    IT: 'Italian',
    ES: 'Spanish',
    PT: 'Portuguese',
    JP: 'Japanese',
    KR: 'Korean',
    ZH: 'Chinese',
  };
  return names[value.trim().toLocaleUpperCase('en-US')] ?? value.trim();
}

export function resolveLoanCatalogCard(
  loan: CardLoanSummary,
  catalogAssets: readonly DemoAsset[],
  ownedAssets: readonly DemoAsset[] = [],
): DemoAsset {
  const keys = [loan.catalogAssetId, loan.cardVariantId].filter(
    (value): value is string => Boolean(value && value.trim()),
  );

  for (const key of keys) {
    const matchedCatalog = catalogAssets.find((c) => c.id === key || c.catalogId === key);
    if (matchedCatalog) return matchedCatalog;
  }

  for (const key of keys) {
    const matchedOwned = ownedAssets.find((a) => a.catalogId === key || a.id === key);
    if (matchedOwned) return matchedOwned;
  }

  return {
    id: loan.catalogAssetId || loan.cardVariantId || `loan-card-${loan.id}`,
    catalogId: loan.catalogAssetId || undefined,
    name: loan.cardName || (loan.role === 'lender' ? 'Lent Card' : 'Borrowed Card'),
    set: loan.cardSetName || 'One Piece Card Game',
    setCode: loan.cardSetCode || 'OP',
    number: loan.cardNumber || '',
    rarity: loan.cardRarity || 'Card',
    variant: loan.cardVariantName || 'Standard',
    kind: 'card',
    condition: humanizeLoanCondition(loan.condition, 'Near Mint'),
    language: humanizeLoanLanguage(loan.language, 'English'),
    quantity: Math.max(1, loan.quantity ?? 1),
    color: 'red',
    imageUrl: loan.cardImageUrl,
    imageState: loan.cardImageUrl ? 'available' : undefined,
    addedAt: loan.lentAt,
    quote: {
      cardmarket: loan.lentValueAmount > 0 ? loan.lentValueAmount : null,
      tcgplayer: null,
    },
    change: {
      cardmarket: { '1D': null, '1W': null, '1M': null },
      tcgplayer: { '1D': null, '1W': null, '1M': null },
    },
  };
}

export function createLentAsset(catalogCard: DemoAsset, loan: CardLoanSummary): DemoAsset {
  const resolvedCatalogId = catalogCard.catalogId ?? catalogCard.id;
  return {
    ...catalogCard,
    id: `lent-${loan.id}`,
    catalogId: resolvedCatalogId,
    collectionItemId: loan.sourceCollectionItemId,
    quantity: Math.max(1, loan.quantity ?? 1),
    condition: humanizeLoanCondition(loan.condition, catalogCard.condition),
    language: humanizeLoanLanguage(loan.language, catalogCard.language),
    addedAt: loan.lentAt,
    loan: {
      ...loan,
      role: 'lender',
      otherPartyId: loan.borrowerId,
      otherPartyName: loan.borrowerName,
      otherPartyUsername: loan.borrowerUsername,
    },
  };
}

export function createBorrowedAsset(catalogCard: DemoAsset, loan: CardLoanSummary): DemoAsset {
  const resolvedCatalogId = catalogCard.catalogId ?? catalogCard.id;
  return {
    ...catalogCard,
    id: `borrowed-${loan.id}`,
    catalogId: resolvedCatalogId,
    collectionItemId: `borrowed-item-${loan.id}`,
    quantity: Math.max(1, loan.quantity ?? 1),
    condition: humanizeLoanCondition(loan.condition, catalogCard.condition),
    language: humanizeLoanLanguage(loan.language, catalogCard.language),
    addedAt: loan.lentAt,
    loan: {
      ...loan,
      role: 'borrower',
      otherPartyId: loan.lenderId,
      otherPartyName: loan.lenderName,
      otherPartyUsername: loan.lenderUsername,
    },
  };
}

export function applyLoansToAssets(
  assets: readonly DemoAsset[],
  loans: readonly CardLoanSummary[],
  catalogAssets: readonly DemoAsset[],
  currentUserId?: string,
): DemoAsset[] {
  const activeLoans = loans.filter((l) => l.status === 'active');

  const workingAssets = assets.map((asset) => {
    if (asset.loan && asset.loan.status === 'returned') {
      return restoreReturnedAsset(asset);
    }
    return asset;
  });
  const remainingQuantities = workingAssets.map((asset) => (asset.loan ? 0 : asset.quantity));
  const consumedCompletely = workingAssets.map((asset) => Boolean(asset.loan));
  const extraLentAssets: DemoAsset[] = [];

  for (const loan of activeLoans) {
    const isLender = currentUserId
      ? loan.lenderId === currentUserId
      : loan.role === 'lender' || loan.lenderId === 'demo-user';
    if (!isLender) continue;

    if (workingAssets.some((asset) => asset.loan?.id === loan.id)) continue;

    const keys = [loan.catalogAssetId, loan.cardVariantId].filter(
      (value): value is string => Boolean(value && value.trim()),
    );
    const loanQty = Math.max(1, loan.quantity ?? 1);

    let matchIndex = loan.sourceCollectionItemId
      ? workingAssets.findIndex(
          (asset, idx) =>
            !consumedCompletely[idx]
            && remainingQuantities[idx] > 0
            && asset.collectionItemId === loan.sourceCollectionItemId,
        )
      : -1;

    if (matchIndex === -1 && keys.length > 0) {
      matchIndex = workingAssets.findIndex(
        (asset, idx) =>
          !consumedCompletely[idx]
          && remainingQuantities[idx] > 0
          && ((asset.catalogId && keys.includes(asset.catalogId)) || keys.includes(asset.id)),
      );
    }

    if (matchIndex !== -1) {
      const matched = workingAssets[matchIndex];
      const available = remainingQuantities[matchIndex];
      const hadSplitBefore = available < matched.quantity;
      if (available <= loanQty && !hadSplitBefore) {
        workingAssets[matchIndex] = markAssetAsLent(matched, loan);
        remainingQuantities[matchIndex] = 0;
        consumedCompletely[matchIndex] = true;
      } else {
        const deduct = Math.min(available, loanQty);
        remainingQuantities[matchIndex] = available - deduct;
        workingAssets[matchIndex] = {
          ...matched,
          quantity: remainingQuantities[matchIndex],
        };
        extraLentAssets.push({
          ...markAssetAsLent(matched, loan),
          id: `${matched.id}-lent-${loan.id}`,
          quantity: deduct,
        });
      }
    } else {
      const catalogCard = resolveLoanCatalogCard(loan, catalogAssets, assets);
      extraLentAssets.push(createLentAsset(catalogCard, loan));
    }
  }

  const borrowedAssets: DemoAsset[] = [];
  for (const loan of activeLoans) {
    const isBorrower = currentUserId
      ? loan.borrowerId === currentUserId
      : loan.role === 'borrower' || loan.borrowerId === 'demo-user' || loan.borrowerId === 'user-me';
    if (isBorrower) {
      const catalogCard = resolveLoanCatalogCard(loan, catalogAssets, assets);
      borrowedAssets.push(createBorrowedAsset(catalogCard, loan));
    }
  }

  return [
    ...workingAssets.filter((asset, idx) => Boolean(asset.loan) || remainingQuantities[idx] > 0),
    ...extraLentAssets,
    ...borrowedAssets,
  ];
}

export function confirmLoanReturn(
  loan: CardLoanSummary,
  callerUserId: string,
  note?: string,
): { readonly updatedLoan: CardLoanSummary; readonly isFullyReturned: boolean } {
  const isLender = callerUserId === loan.lenderId;
  const isBorrower = callerUserId === loan.borrowerId;
  const trimmedNote = note?.trim() ? note.trim().slice(0, 500) : undefined;

  if (isLender) {
    const updatedLoan: CardLoanSummary = {
      ...loan,
      lenderReturned: true,
      returnNote: trimmedNote ?? loan.returnNote,
      lastReturnDecision: 'confirmed',
      lastReturnDecisionAt: new Date().toISOString(),
      status: 'returned',
    };
    return { updatedLoan, isFullyReturned: true };
  }

  const borrowerReturned = isBorrower ? true : loan.borrowerReturned;
  const isFullyReturned = Boolean(loan.lenderReturned && borrowerReturned);

  const updatedLoan: CardLoanSummary = {
    ...loan,
    borrowerReturned,
    ...(isBorrower
      ? {
          returnNote: undefined,
          lastReturnDecision: undefined,
          lastReturnDecisionAt: undefined,
        }
      : {}),
    status: isFullyReturned ? 'returned' : 'active',
  };

  return { updatedLoan, isFullyReturned };
}

export function denyLoanReturn(
  loan: CardLoanSummary,
  callerUserId: string,
  note?: string,
): CardLoanSummary {
  if (callerUserId !== loan.lenderId || loan.status !== 'active') {
    return loan;
  }
  const trimmedNote = note?.trim() ? note.trim().slice(0, 500) : undefined;
  return {
    ...loan,
    borrowerReturned: false,
    lenderReturned: false,
    returnNote: trimmedNote,
    lastReturnDecision: 'denied',
    lastReturnDecisionAt: new Date().toISOString(),
    status: 'active',
  };
}

export function restoreReturnedAsset(asset: DemoAsset): DemoAsset {
  const copy = { ...asset };
  delete copy.loan;
  return copy;
}

export function filterAssetsByTab(
  assets: readonly DemoAsset[],
  tab: 'card' | 'sealed' | 'lent' | 'borrowed',
): DemoAsset[] {
  if (tab === 'card') {
    return assets.filter((asset) => asset.kind === 'card' && !asset.loan);
  }
  if (tab === 'sealed') {
    return assets.filter((asset) => asset.kind === 'sealed' && !asset.loan);
  }
  if (tab === 'lent') {
    return assets.filter(
      (asset) => asset.loan?.role === 'lender' && asset.loan.status === 'active',
    );
  }
  if (tab === 'borrowed') {
    return assets.filter(
      (asset) => asset.loan?.role === 'borrower' && asset.loan.status === 'active',
    );
  }
  return [];
}

export function loadLocalLoans(): CardLoanSummary[] {
  if (typeof localStorage === 'undefined') return [];
  try {
    const raw = localStorage.getItem(LOCAL_CARD_LOANS_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

export function saveLocalLoans(loans: readonly CardLoanSummary[]): void {
  if (typeof localStorage === 'undefined') return;
  try {
    localStorage.setItem(LOCAL_CARD_LOANS_KEY, JSON.stringify(loans));
  } catch {
    // Ignore localStorage persistence errors
  }
}
