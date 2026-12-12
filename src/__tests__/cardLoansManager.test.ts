import { describe, expect, it } from 'vitest';
import type { DemoAsset } from '../data/demo';
import type { CommunityTradePostV6, LendingOfferSummary } from '../domain/communityTradingV6';
import {
  applyLoansToAssets,
  confirmLoanReturn,
  createBorrowedAsset,
  createLoanFromOffer,
  denyLoanReturn,
  filterAssetsByTab,
  markAssetAsLent,
  restoreReturnedAsset,
} from '../domain/cardLoansManager';

const dummyLenderAsset: DemoAsset = {
  id: 'card-op01-016',
  collectionItemId: 'item-lender-001',
  kind: 'card',
  name: 'Nami',
  set: 'Romance Dawn',
  setCode: 'OP-01',
  number: 'OP01-016',
  rarity: 'Rare',
  variant: 'Alternate Art',
  language: 'English',
  condition: 'Near Mint',
  quantity: 1,
  purchasePrice: 45.0,
  purchaseCurrency: 'EUR',
  note: 'My favorite deck card from tournament 2024',
  addedAt: '2024-03-15T10:00:00.000Z',
  color: 'red',
  quote: { cardmarket: 65.5, tcgplayer: 72.0 },
  change: {
    cardmarket: { '1D': 0, '1W': 2.5, '1M': 5.0 },
    tcgplayer: { '1D': 0, '1W': 1.0, '1M': 3.0 },
  },
  acquisitionLots: [
    {
      id: 'lot-001',
      addedAt: '2024-03-15T10:00:00.000Z',
      quantity: 1,
      quoteAtAdd: { cardmarket: 45.0, tcgplayer: 50.0 },
      purchasePrice: 45.0,
      purchaseCurrency: 'EUR',
    },
  ],
};

const dummyTradePost: CommunityTradePostV6 = {
  id: 'post-borrow-001',
  communityId: 'comm-dresden',
  authorId: 'user-borrower',
  authorName: 'Borrower Ben',
  authorUsername: 'borrower_ben',
  authorInitials: 'BB',
  postKind: 'borrow_card',
  exchangeMode: 'open',
  cashAmountCents: null,
  primaryAssetId: 'card-op01-016',
  specificAssetId: null,
  offeredCollectionItemId: null,
  offeredQuantity: 0,
  quantity: 1,
  condition: 'near_mint',
  language: 'EN',
  notes: 'Need this card for local championship this weekend',
  status: 'open',
  createdAt: '2026-10-02T12:00:00.000Z',
  own: false,
};

const dummyOffer: LendingOfferSummary = {
  id: 'offer-001',
  tradePostId: 'post-borrow-001',
  lenderId: 'user-lender',
  lenderName: 'Lender Larry',
  lenderUsername: 'lender_larry',
  lenderCollectionItemId: 'item-lender-001',
  status: 'offered',
  createdAt: '2026-10-02T12:30:00.000Z',
};

describe('cardLoansManager', () => {
  it('creates an active loan contract capturing loan date and market value', () => {
    const loan = createLoanFromOffer({
      tradePost: dummyTradePost,
      offer: dummyOffer,
      lenderAsset: dummyLenderAsset,
      borrowerId: 'user-borrower',
      borrowerName: 'Borrower Ben',
      borrowerUsername: 'borrower_ben',
      lentAt: '2026-10-02T13:00:00.000Z',
      lentValueAmount: 65.5,
    });

    expect(loan.lenderId).toBe('user-lender');
    expect(loan.borrowerId).toBe('user-borrower');
    expect(loan.lentValueAmount).toBe(65.5);
    expect(loan.lentAt).toBe('2026-10-02T13:00:00.000Z');
    expect(loan.lenderReturned).toBe(false);
    expect(loan.borrowerReturned).toBe(false);
    expect(loan.status).toBe('active');
  });

  it('marks lender asset as lent while strictly preserving original metadata', () => {
    const loan = createLoanFromOffer({
      tradePost: dummyTradePost,
      offer: dummyOffer,
      lenderAsset: dummyLenderAsset,
      borrowerId: 'user-borrower',
      borrowerName: 'Borrower Ben',
      lentValueAmount: 65.5,
    });

    const lentAsset = markAssetAsLent(dummyLenderAsset, loan);

    expect(lentAsset.loan?.role).toBe('lender');
    expect(lentAsset.loan?.lentValueAmount).toBe(65.5);
    // Invariants: original data must never be altered or lost
    expect(lentAsset.addedAt).toBe('2024-03-15T10:00:00.000Z');
    expect(lentAsset.purchasePrice).toBe(45.0);
    expect(lentAsset.note).toBe('My favorite deck card from tournament 2024');
    expect(lentAsset.acquisitionLots).toHaveLength(1);
  });

  it('creates borrower asset under Borrowed section with loan reference', () => {
    const loan = createLoanFromOffer({
      tradePost: dummyTradePost,
      offer: dummyOffer,
      lenderAsset: dummyLenderAsset,
      borrowerId: 'user-borrower',
      borrowerName: 'Borrower Ben',
      lentValueAmount: 65.5,
    });

    const borrowedAsset = createBorrowedAsset(dummyLenderAsset, loan);

    expect(borrowedAsset.loan?.role).toBe('borrower');
    expect(borrowedAsset.loan?.otherPartyName).toBe('Lender Larry');
    expect(borrowedAsset.loan?.lentValueAmount).toBe(65.5);
    expect(borrowedAsset.quantity).toBe(1);
  });

  it('filters assets correctly into Cards, Sealed, Lent, and Borrowed tabs', () => {
    const loan = createLoanFromOffer({
      tradePost: dummyTradePost,
      offer: dummyOffer,
      lenderAsset: dummyLenderAsset,
      borrowerId: 'user-borrower',
      borrowerName: 'Borrower Ben',
      lentValueAmount: 65.5,
    });

    const lentAsset = markAssetAsLent(dummyLenderAsset, loan);
    const regularCard: DemoAsset = { ...dummyLenderAsset, id: 'card-op01-001' };
    const sealedAsset: DemoAsset = { ...dummyLenderAsset, id: 'sealed-001', kind: 'sealed' };
    const borrowedAsset = createBorrowedAsset(dummyLenderAsset, loan);

    const pool = [regularCard, sealedAsset, lentAsset, borrowedAsset];

    expect(filterAssetsByTab(pool, 'card')).toEqual([regularCard]);
    expect(filterAssetsByTab(pool, 'sealed')).toEqual([sealedAsset]);
    expect(filterAssetsByTab(pool, 'lent')).toEqual([lentAsset]);
    expect(filterAssetsByTab(pool, 'borrowed')).toEqual([borrowedAsset]);
  });

  it('supports borrower return request -> lender confirm/deny with note, and immediate lender return', () => {
    const loan = createLoanFromOffer({
      tradePost: dummyTradePost,
      offer: dummyOffer,
      lenderAsset: dummyLenderAsset,
      borrowerId: 'user-borrower',
      borrowerName: 'Borrower Ben',
      lentValueAmount: 65.5,
    });

    // Step 1: Borrower marks returned -> waits for lender confirm or deny
    const step1 = confirmLoanReturn(loan, 'user-borrower');
    expect(step1.updatedLoan.borrowerReturned).toBe(true);
    expect(step1.updatedLoan.lenderReturned).toBe(false);
    expect(step1.isFullyReturned).toBe(false);
    expect(step1.updatedLoan.status).toBe('active');

    // Step 2: Lender denies with note -> resets borrowerReturned and saves note
    const denied = denyLoanReturn(step1.updatedLoan, 'user-lender', 'Card was not handed back yet');
    expect(denied.borrowerReturned).toBe(false);
    expect(denied.lenderReturned).toBe(false);
    expect(denied.lastReturnDecision).toBe('denied');
    expect(denied.returnNote).toBe('Card was not handed back yet');
    expect(denied.status).toBe('active');

    // Step 3: Borrower marks returned again, lender confirms with note
    const step3 = confirmLoanReturn(denied, 'user-borrower');
    expect(step3.updatedLoan.borrowerReturned).toBe(true);
    expect(step3.updatedLoan.lastReturnDecision).toBeUndefined();
    const confirmed = confirmLoanReturn(step3.updatedLoan, 'user-lender', 'Returned in NM condition');
    expect(confirmed.isFullyReturned).toBe(true);
    expect(confirmed.updatedLoan.status).toBe('returned');
    expect(confirmed.updatedLoan.lastReturnDecision).toBe('confirmed');
    expect(confirmed.updatedLoan.returnNote).toBe('Returned in NM condition');

    // Lender can also mark returned directly without waiting for borrower
    const directReturn = confirmLoanReturn(loan, 'user-lender', 'Handed back in person');
    expect(directReturn.isFullyReturned).toBe(true);
    expect(directReturn.updatedLoan.lenderReturned).toBe(true);
    expect(directReturn.updatedLoan.borrowerReturned).toBe(false);
    expect(directReturn.updatedLoan.status).toBe('returned');
    expect(directReturn.updatedLoan.returnNote).toBe('Handed back in person');
  });

  it('restores the returned card to active collection preserving original history', () => {
    const loan = createLoanFromOffer({
      tradePost: dummyTradePost,
      offer: dummyOffer,
      lenderAsset: dummyLenderAsset,
      borrowerId: 'user-borrower',
      borrowerName: 'Borrower Ben',
      lentValueAmount: 65.5,
    });

    const lentAsset = markAssetAsLent(dummyLenderAsset, loan);
    const restored = restoreReturnedAsset(lentAsset);

    expect(restored.loan).toBeUndefined();
    expect(restored.addedAt).toBe('2024-03-15T10:00:00.000Z');
    expect(restored.purchasePrice).toBe(45.0);
    expect(restored.note).toBe('My favorite deck card from tournament 2024');
    expect(restored.acquisitionLots).toHaveLength(1);
  });

  it('shows lent cards even when sourceCollectionItemId is missing or card is absent from collection_items', () => {
    const catalogCard: DemoAsset = {
      ...dummyLenderAsset,
      id: 'card-optcg-nami-016',
      catalogId: 'card-optcg-nami-016',
      collectionItemId: undefined,
      imageUrl: 'https://example.test/nami.jpg',
    };

    const loanFromDbWithoutSourceItem = {
      id: 'loan-db-1',
      communityId: 'comm-dresden',
      lenderId: 'user-lender',
      lenderName: 'lender_larry',
      lenderUsername: 'lender_larry',
      borrowerId: 'user-borrower',
      borrowerName: 'borrower_ben',
      borrowerUsername: 'borrower_ben',
      cardVariantId: 'uuid-variant-1',
      catalogAssetId: 'card-optcg-nami-016',
      sourceCollectionItemId: undefined,
      quantity: 1,
      role: 'lender' as const,
      otherPartyId: 'user-borrower',
      otherPartyName: 'borrower_ben',
      otherPartyUsername: 'borrower_ben',
      lentAt: '2026-12-10T10:00:00.000Z',
      lentValueAmount: 65.5,
      lentValueCurrency: 'EUR',
      lenderReturned: false,
      borrowerReturned: false,
      status: 'active' as const,
    };

    // Case 1: Lender did not have the card in collection_items
    const lenderResultNoOwned = applyLoansToAssets([], [loanFromDbWithoutSourceItem], [catalogCard], 'user-lender');
    const lentWithoutOwned = filterAssetsByTab(lenderResultNoOwned, 'lent');
    expect(lentWithoutOwned).toHaveLength(1);
    expect(lentWithoutOwned[0].name).toBe('Nami');
    expect(lentWithoutOwned[0].imageUrl).toBe('https://example.test/nami.jpg');
    expect(lentWithoutOwned[0].catalogId).toBe('card-optcg-nami-016');

    // Case 2: Lender owns 3 copies under production holding-* id and lends 1
    const ownedThreeCopies: DemoAsset = {
      ...catalogCard,
      id: 'holding-item-123',
      collectionItemId: 'item-123',
      quantity: 3,
    };
    const lenderResultOwned = applyLoansToAssets([ownedThreeCopies], [loanFromDbWithoutSourceItem], [catalogCard], 'user-lender');
    expect(filterAssetsByTab(lenderResultOwned, 'card')).toHaveLength(1);
    expect(filterAssetsByTab(lenderResultOwned, 'card')[0].quantity).toBe(2);
    expect(filterAssetsByTab(lenderResultOwned, 'lent')).toHaveLength(1);
    expect(filterAssetsByTab(lenderResultOwned, 'lent')[0].quantity).toBe(1);
    expect(filterAssetsByTab(lenderResultOwned, 'lent')[0].imageUrl).toBe('https://example.test/nami.jpg');

    // Case 3: Borrower sees full card art, name, catalogId, and original owner
    const borrowerResult = applyLoansToAssets([], [loanFromDbWithoutSourceItem], [catalogCard], 'user-borrower');
    const borrowed = filterAssetsByTab(borrowerResult, 'borrowed');
    expect(borrowed).toHaveLength(1);
    expect(borrowed[0].name).toBe('Nami');
    expect(borrowed[0].imageUrl).toBe('https://example.test/nami.jpg');
    expect(borrowed[0].catalogId).toBe('card-optcg-nami-016');
    expect(borrowed[0].loan?.lenderUsername).toBe('lender_larry');
  });
});
