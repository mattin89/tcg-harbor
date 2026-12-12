import { useEffect, useState } from 'react';
import {
  type AcquisitionLot,
  type DemoAsset,
  type Market,
  catalogAssets,
  currencyFor,
  formatMoney,
  marketDataMeta,
} from '../data/demo';
import {
  buildMultiPointCurve,
  extractAssetAveragePrice,
  extractAssetPriceFromHistory,
  type UserCardPriceHistory,
} from '../domain/cardPriceHistory';
import {
  chooseOriginalRegularArt,
  isExclusiveCard,
  isSameMarketVersion,
  resolveCardmarketArtworkReferenceV10,
} from '../domain/cardmarketSearchReferenceV10';
import { catalogCardGroupIdV5 } from '../domain/catalogSearchV5';
import cardmarketCanonicalUrls from '../data/generated/cardmarket-canonical-urls.json';
import { Icon } from './Icon';
import { Button, CardArt, Chip, Modal, PriceChart, Trend } from './ui';

export function marketSourceDate(market: Market): string {
  const raw = market === 'cardmarket' ? marketDataMeta.cardmarket.createdAt : marketDataMeta.optcg.createdAt;
  return new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'short', year: 'numeric' }).format(new Date(raw));
}

export function assetUsSourceLabel(asset: DemoAsset): string {
  return `${asset.usPriceSource ?? (asset.kind === 'card' ? 'OPTCG API market' : 'US market reference')} · USD`;
}

export function assetUsSourceDate(asset: DemoAsset): string {
  const raw = asset.sourceUpdatedAt?.tcgcsv ?? asset.sourceUpdatedAt?.optcg ?? marketDataMeta.optcg.createdAt;
  return new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'short', year: 'numeric' }).format(new Date(raw));
}

export function latestAcquisition(asset: DemoAsset): AcquisitionLot | undefined {
  return asset.acquisitionLots?.at(-1);
}

export function initialAcquisition(asset: DemoAsset): AcquisitionLot | undefined {
  return asset.acquisitionLots?.[0];
}

export const SPECIAL_EXPANSIONS: Record<string, string> = {
  // Mainline Boosters
  OP01: 'Romance-Dawn',
  OP02: 'Paramount-War',
  OP03: 'Pillars-of-Strength',
  OP04: 'Kingdoms-of-Intrigue',
  OP05: 'Awakening-of-the-New-Era',
  OP06: 'Wings-of-the-Captain',
  OP07: '500-Years-into-the-Future',
  OP08: 'Two-Legends',
  OP09: 'Emperors-in-the-New-World',
  OP10: 'Royal-Blood',
  OP11: 'A-Fist-of-Divine-Speed',
  OP12: 'Legacy-of-the-Master',
  OP13: 'Carrying-on-his-Will',
  OP14: 'The-Azure-Seas-Seven',
  'OP14-EB04': 'The-Azure-Seas-Seven',
  OP15: 'Adventure-on-Kamis-Island',
  'OP15-EB04': 'Adventure-on-Kamis-Island',
  OP16: 'OP16',
  OP17: 'OP17',
  OP18: 'The-Dominance-of-God',
  OP19: 'OP19',

  // Extra Boosters
  EB01: 'Memorial-Collection',
  EB02: 'Anime-25th-Collection',
  EB03: 'Heroines-Edition',
  EB04: 'The-Azure-Seas-Seven',
  EB05: 'Heroines-Edition-Vol2',

  // Premium Boosters
  PRB01: 'The-Best',
  PRB02: 'The-Best-Vol2',

  // Starter Decks
  ST01: 'Starter-Deck-Straw-Hat-Crew',
  ST02: 'Starter-Deck-Worst-Generation',
  ST03: 'Starter-Deck-The-Seven-Warlords-of-the-Sea',
  ST04: 'Starter-Deck-Animal-Kingdom-Pirates',
  ST05: 'Starter-Deck-ONE-PIECE-FILM-edition',
  ST06: 'Starter-Deck-Absolute-Justice',
  ST07: 'Starter-Deck-Big-Mom-Pirates',
  ST08: 'Starter-Deck-MonkeyDLuffy',
  ST09: 'Starter-Deck-Yamato',
  ST10: 'Ultra-Deck-The-Three-Captains',
  ST11: 'Starter-Deck-Uta',
  ST12: 'Starter-Deck-Zoro-Sanji',
  ST13: 'Ultimate-Deck-The-Three-Brothers',
  ST14: 'Starter-Deck-3D2Y',
  ST15: 'Starter-Deck-EdwardNewgate',
  ST16: 'Starter-Deck-Green-Uta',
  ST17: 'Starter-Deck-Donquixote-Doflamingo',
  ST18: 'Starter-Deck-Purple-MonkeyDLuffy',
  ST19: 'Starter-Deck-Smoker',
  ST20: 'Starter-Deck-Charlotte-Katakuri',
  ST21: 'Ultra-Deck-EX-Gear-5',
  ST22: 'Starter-Deck-EX-Ace-Newgate',
  ST23: 'Starter-Deck-Red-Shanks',
  ST24: 'Starter-Deck-Green-Jewlery-Bonney',
  ST25: 'Starter-Deck-Blue-Buggy',
  ST26: 'Starter-Deck-Purple-Black-MonkeyDLuffy',
  ST27: 'Starter-Deck-Black-MarshallDTeach',
  ST28: 'Starter-Deck-Green-Yellow-Yamato',
  ST29: 'Starter-Deck-Egghead',
  ST30: 'Starter-Deck-EX-Luffy-Ace',
  ST31: 'Starter-Deck-Red-MonkeyDLuffy',
  ST32: 'Starter-Deck-Green-Roronoa-Zoro',
  ST33: 'Starter-Deck-Blue-Kuzan',
  ST34: 'Starter-Deck-Purple-Charlotte-Katakuri',
  ST35: 'Starter-Deck-RedBlack-Sabo',
  ST36: 'Starter-Deck-Yellow-Eustass-Captain-Kid',

  // Promos
  P: 'Promos',
  PROMO: 'Promos',
  'OP-PR': 'Promos',
  STP: 'Special-Tournaments-Promos',
};

export const CARDMARKET_EXPANSION_SLUGS: Record<number, string> = {
  5262: 'Special-Tournaments-Promos',
  5267: 'Unnumbered-Promos',
  5230: 'Promos',
};

export const ASIAN_EXPANSIONS: Record<string, string> = {
  // Mainline Boosters (Asian / Non-English / Asia Region Legal)
  OP01: 'Romance-Dawn-Japanese',
  OP02: 'Paramount-War-Japanese',
  OP03: 'Pillars-of-Strength-Japanese',
  OP04: 'Kingdoms-of-Intrigue-Japanese',
  OP05: 'Awakening-of-the-New-Era-Japanese',
  OP06: 'Wings-of-the-Captain-Japanese',
  OP07: '500-Years-into-the-Future-Japanese',
  OP08: 'Two-Legends-Non-English',
  OP09: 'Emperors-in-the-New-World-Non-English',
  OP10: 'Royal-Blood-Non-English',
  OP11: 'A-Fist-of-Divine-Speed-Non-English',
  OP12: 'Bonds-of-Master-and-Disciple-Non-English',
  OP13: 'Carrying-on-his-Will-Non-English',
  OP14: 'Egghead-Crisis-Asia-Region-Legal',
  'OP15-EB04': 'Adventure-on-Kamis-Island-Asia-Region-Legal',
  OP15: 'Adventure-on-Kamis-Island-Asia-Region-Legal',
  OP16: 'OP16',
  OP17: 'OP17',
  OP18: 'The-Dominance-of-God',
  OP19: 'OP19',

  // Extra Boosters
  EB01: 'Memorial-Collection-Japanese',
  EB02: 'Anime-25th-Collection-Japanese',
  EB03: 'Heroines-Edition-Asia-Region-Legal',
  EB04: 'The-Azure-Seas-Seven-Asia-Region-Legal',
  EB05: 'Heroines-Edition-Vol2',

  // Premium Boosters
  PRB01: 'The-Best-Non-English',
  PRB02: 'The-Best-Vol-2-Non-English',

  // Starter Decks
  ST01: 'Starter-Deck-Straw-Hat-Crew-Non-English',
  ST02: 'Starter-Deck-Worst-Generation-Non-English',
  ST03: 'Starter-Deck-The-Seven-Warlords-of-the-Sea-Non-English',
  ST04: 'Starter-Deck-Animal-Kingdom-Pirates-Non-English',
  ST05: 'Starter-Deck-ONE-PIECE-FILM-edition',
  ST06: 'Starter-Deck-Absolute-Justice',
  ST07: 'Starter-Deck-Big-Mom-Pirates',
  ST08: 'Starter-Deck-MonkeyDLuffy',
  ST09: 'Starter-Deck-Yamato-Non-English',
  ST10: 'Ultimate-Deck-The-Three-Captains-Japanese',
  ST11: 'Starter-Deck-Uta-Japanese',
  ST12: 'Starter-Deck-Zoro-Sanji-Japanese',
  ST13: 'Ultra-Deck-The-Three-Brothers-Japanese',
  ST14: 'Starter-Deck-3D2Y-Japanese',
  ST15: 'Starter-Deck-EdwardNewgate-Non-English',
  ST16: 'Starter-Deck-Green-Uta-Non-English',
  ST17: 'Starter-Deck-Donquixote-Doflamingo-Non-English',
  ST18: 'Starter-Deck-Purple-MonkeyDLuffy-Non-English',
  ST19: 'Starter-Deck-Smoker-Non-English',
  ST20: 'Starter-Deck-Charlotte-Katakuri-Non-English',
  ST21: 'Starter-Deck-EX-Gear-5-Non-English',
  ST22: 'Starter-Deck-EX-Ace-Newgate-Non-English',
  ST23: 'Starter-Deck-Red-Shanks-Non-English',
  ST24: 'Starter-Deck-Green-Jewelry-Bonney-Non-English',
  ST25: 'Starter-Deck-Blue-Buggy-Non-English',
  ST26: 'Starter-Deck-Purple-Black-MonkeyDLuffy-Non-English',
  ST27: 'Starter-Deck-Black-MarshallDTeach-Non-English',
  ST28: 'Starter-Deck-Green-Yellow-Yamato-Non-English',
  ST29: 'Starter-Deck-Egghead-Asia-Region-Legal',
  ST30: 'Starter-Deck-EX-Luffy-Ace-Asia-Region-Legal',
  ST31: 'Starter-Deck-Red-MonkeyDLuffy-Asia-Region-Legal',
  ST32: 'Starter-Deck-Green-Roronoa-Zoro-Asia-Region-Legal',
  ST33: 'Starter-Deck-Blue-Kuzan-Asia-Region-Legal',
  ST34: 'Starter-Deck-Purple-Charlotte-Katakuri-Asia-Region-Legal',
  ST35: 'Starter-Deck-RedBlack-Sabo-Asia-Region-Legal',
  ST36: 'Starter-Deck-Yellow-Eustass-Captain-Kid-Asia-Region-Legal',

  // Promos
  P: 'Promos-Japanese',
  PROMO: 'Promos-Japanese',
  'OP-PR': 'Promos-Japanese',
};

export function cleanCardmarketCardName(name: string): string {
  // Strip trailing numeric or set-code suffixes like (056), (022), (OP16-056),
  // while preserving character aliases and epithets like (Galdino), (Bentham), (Daz.Bonez).
  let cleaned = name.replace(/\s*\(\d{1,4}\)\s*$/, '').trim();
  cleaned = cleaned.replace(/\s*\([A-Za-z]{1,4}\d{0,2}-\d{2,4}\)\s*$/, '').trim();
  cleaned = cleaned.replace(/^[\s.·!?'"-]+/, '');
  // Normalize "Mr. 3" or "Mr.3" or "Mr 3" to "Mr3", and "Miss." to "Miss"
  cleaned = cleaned.replace(/\bMr[.]?\s*(\d)/gi, 'Mr$1');
  cleaned = cleaned.replace(/\bMiss[.]?\s*/gi, 'Miss');
  // Periods in character names (e.g. Monkey.D.Luffy -> MonkeyDLuffy, Edward.Newgate -> EdwardNewgate)
  // are stripped rather than turned into hyphens.
  cleaned = cleaned.replace(/\./g, '');
  // Eliminate space around parentheses so aliases like "Mr 3 (Galdino)" or "Chadros (Brownbeard)" join cleanly
  cleaned = cleaned.replace(/\s*\(\s*/g, '(').replace(/\s*\)/g, ')');
  cleaned = cleaned.replace(/[\s_]+/g, '-');
  cleaned = cleaned.replace(/['"!?/:;,#&()]/g, '');
  cleaned = cleaned.replace(/-+/g, '-');
  cleaned = cleaned.replace(/^-|-$/g, '');
  return cleaned;
}

export const CARDMARKET_LANG_PARAM: Record<string, number> = {
  English: 1,
  French: 2,
  German: 3,
  Spanish: 4,
  Italian: 5,
  Chinese: 6,
  'Simplified Chinese': 6,
  Japanese: 7,
  Korean: 10,
};

export function cleanCardmarketSealedSlug(name: string): string {
  let cleaned = name;
  if (/starter deck|demo deck/i.test(cleaned)) {
    cleaned = cleaned
      .replace(/Monkey\.D\.Luffy/gi, 'MonkeyDLuffy')
      .replace(/Edward\.Newgate/gi, 'EdwardNewgate')
      .replace(/Marshall\.D\.Teach/gi, 'MarshallDTeach')
      .replace(/Donquixote\.Doflamingo/gi, 'DonquixoteDoflamingo')
      .replace(/Trafalgar\.D\.Water\.Law/gi, 'TrafalgarDWaterLaw')
      .replace(/Portgas\.D\.Ace/gi, 'PortgasDAce')
      .replace(/Gol\.D\.Roger/gi, 'GolDRoger');
  }

  return cleaned
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[’']/g, '')
    .replace(/&/g, '-and-')
    .replace(/[^a-z0-9]+/gi, '-')
    .replace(/^-+|-+$/g, '');
}

export function cardmarketProductUrl(asset: DemoAsset): string {
  const lang = typeof navigator !== 'undefined' && navigator.language?.toLowerCase().startsWith('de') ? 'de' : 'en';

  const canonicalMap = (cardmarketCanonicalUrls ?? {}) as Record<string, string>;
  const langId = asset.language ? CARDMARKET_LANG_PARAM[asset.language] : undefined;

  if (asset.cardmarketProductId && canonicalMap[String(asset.cardmarketProductId)]) {
    const slug = canonicalMap[String(asset.cardmarketProductId)];
    let fullUrl = '';
    if (slug.startsWith('http://') || slug.startsWith('https://')) {
      fullUrl = slug;
    } else if (slug.startsWith('/Products/')) {
      fullUrl = `https://www.cardmarket.com/${lang}/OnePiece${slug}`;
    } else if (
      slug.startsWith('Boosters/') ||
      slug.startsWith('Booster-Boxes/') ||
      slug.startsWith('Preconstructed-Decks/') ||
      slug.startsWith('Promo-Products/') ||
      slug.startsWith('Singles/')
    ) {
      fullUrl = `https://www.cardmarket.com/${lang}/OnePiece/Products/${slug}`;
    } else {
      fullUrl = `https://www.cardmarket.com/${lang}/OnePiece/Products/Singles/${slug}`;
    }

    if (fullUrl.includes('/Singles/') && langId && langId !== 1 && !fullUrl.includes('language=')) {
      return `${fullUrl}?language=${langId}`;
    }
    return fullUrl;
  }

  if (asset.kind === 'card' && asset.number && asset.number !== 'DON!!') {
    const isAsianLanguage = asset.language === 'Japanese' || asset.language === 'Chinese' || asset.language === 'Simplified Chinese' || asset.language === 'Korean';

    let expansion = '';
    const expansionId = asset.cardmarketExpansionId ?? asset.cardmarketArtworkReference?.expansionId;
    if (expansionId && CARDMARKET_EXPANSION_SLUGS[expansionId]) {
      expansion = CARDMARKET_EXPANSION_SLUGS[expansionId];
    } else if (
      asset.set === 'Special Tournaments Promos' ||
      asset.setCode === 'STP' ||
      /treasure cup|championship|tournament|winner|finalist|coliseum champion|trophy|judge pack/i.test(
        `${asset.name} ${asset.variant || ''} ${asset.set || ''}`
      ) ||
      /special tournament/i.test(asset.set || '')
    ) {
      expansion = 'Special-Tournaments-Promos';
    } else if (
      !isAsianLanguage &&
      (asset.setCode === 'P' || asset.setCode === 'PROMO' || (asset.number && /^P-\d+/i.test(asset.number)))
    ) {
      expansion = 'Promos';
    }

    if (!expansion) {

      const cleanSetCode = (asset.setCode || '').replace(/-(?:JP|CN|KR|FR|EN)$/i, '').trim();
      if (isAsianLanguage) {
        if (cleanSetCode) expansion = ASIAN_EXPANSIONS[cleanSetCode] || '';
        if (!expansion && asset.setCode) expansion = ASIAN_EXPANSIONS[asset.setCode] || '';
        if (!expansion) {
          const prefixMatch = asset.number.match(/^([A-Za-z]+[-]?\d+)/);
          if (prefixMatch) {
            const prefix = prefixMatch[1].replace(/[^a-zA-Z0-9]/g, '');
            expansion = ASIAN_EXPANSIONS[prefix] || '';
          }
        }
        if (!expansion && cleanSetCode) {
          expansion = SPECIAL_EXPANSIONS[cleanSetCode] || '';
        }
      } else {
        if (cleanSetCode) expansion = SPECIAL_EXPANSIONS[cleanSetCode] || '';
        if (!expansion && asset.setCode) expansion = SPECIAL_EXPANSIONS[asset.setCode] || '';
        if (!expansion) {
          const prefixMatch = asset.number.match(/^([A-Za-z]+[-]?\d+)/);
          if (prefixMatch) {
            const prefix = prefixMatch[1].replace(/[^a-zA-Z0-9]/g, '');
            expansion = SPECIAL_EXPANSIONS[prefix] || '';
          }
        }
      }
    }

    const cleanName = cleanCardmarketCardName(asset.name);
    const cleanNumber = asset.number.trim();

    let versionSuffix = '';
    const variant = asset.variant || '';
    const pMatch = variant.match(/P(\d+)/i);
    const vMatch = variant.match(/V[.]?(\d+)/i);
    const isExplicitV1 = /(?:version\s*1\b|\bv1\b|\(v\.?1\))/i.test(variant);
    const hasMultipleCardmarketVersions = Boolean(
      (asset.cardmarketArtworkReference?.candidateCount && asset.cardmarketArtworkReference.candidateCount > 1) ||
      (asset.cardmarketCandidates && asset.cardmarketCandidates.length > 1)
    );

    if (pMatch) {
      versionSuffix = `-V${parseInt(pMatch[1], 10) + 1}`;
    } else if (vMatch) {
      versionSuffix = `-V${vMatch[1]}`;
    } else if (/alternate art/i.test(variant)) {
      versionSuffix = '-V2';
    } else if (isExplicitV1 || hasMultipleCardmarketVersions) {
      versionSuffix = '-V1';
    }

    if (cleanName && cleanNumber) {
      const cardSlug = `${cleanName}-${cleanNumber}${versionSuffix}`;
      let finalUrl: string;
      if (expansion) {
        finalUrl = `https://www.cardmarket.com/${lang}/OnePiece/Products/Singles/${expansion}/${cardSlug}`;
      } else {
        finalUrl = `https://www.cardmarket.com/${lang}/OnePiece/Cards/${cardSlug}`;
      }

      if (langId && langId !== 1 && !finalUrl.includes('language=')) {
        return `${finalUrl}?language=${langId}`;
      }
      return finalUrl;
    }
  }

  if (asset.cardmarketProductId && Number.isFinite(asset.cardmarketProductId) && asset.cardmarketProductId > 0) {
    const searchByIdUrl = `https://www.cardmarket.com/${lang}/OnePiece/Products/Search?idProduct=${asset.cardmarketProductId}`;
    if (asset.kind !== 'sealed' && langId && langId !== 1) {
      return `${searchByIdUrl}&language=${langId}`;
    }
    return searchByIdUrl;
  }

  const query = asset.kind === 'sealed' ? asset.name : (asset.number ?? asset.name);
  let searchUrl = `https://www.cardmarket.com/${lang}/OnePiece/Products/Search?searchString=${encodeURIComponent(query || '')}`;
  if (asset.kind !== 'sealed' && langId && langId !== 1) {
    searchUrl += `&language=${langId}`;
  }
  return searchUrl;
}


export function tcgplayerProductUrl(asset: DemoAsset): string {
  if (asset.tcgplayerProductId && Number.isFinite(asset.tcgplayerProductId) && asset.tcgplayerProductId > 0) {
    return `https://www.tcgplayer.com/product/${asset.tcgplayerProductId}`;
  }
  const query = `${asset.name}${asset.number ? ` ${asset.number}` : ''}`;
  return `https://www.tcgplayer.com/search/one-piece-card-game/product?q=${encodeURIComponent(query)}`;
}

let cachedCardGroupIndex: Map<string, DemoAsset[]> | null = null;
export function getCardGroupArts(asset: DemoAsset): DemoAsset[] {
  if (!cachedCardGroupIndex) {
    const map = new Map<string, DemoAsset[]>();
    for (const item of catalogAssets) {
      if (item.kind !== 'card' || item.catalogAliasOf) continue;
      const groupId = catalogCardGroupIdV5(item);
      const existing = map.get(groupId);
      if (existing) {
        existing.push(item);
      } else {
        map.set(groupId, [item]);
      }
    }
    cachedCardGroupIndex = map;
  }
  const groupId = catalogCardGroupIdV5(asset);
  return cachedCardGroupIndex.get(groupId) ?? [asset];
}

export interface AssetDetailModalProps {
  readonly asset: DemoAsset | null;
  readonly onClose: () => void;
  readonly market?: Market;
  readonly priceHistory?: UserCardPriceHistory;
  readonly noteDraft?: string;
  readonly onNoteDraftChange?: (value: string) => void;
  readonly onUpdateQty?: (asset: DemoAsset, delta: number) => Promise<void> | void;
  readonly onSaveChanges?: () => Promise<void> | void;
  readonly onRequestRemove?: (asset: DemoAsset) => void;
  readonly mutating?: boolean;
  readonly onNavigateToCollection?: () => void;
  readonly onConfirmReturn?: (loanId: string, note?: string) => Promise<void> | void;
  readonly onDenyReturn?: (loanId: string, note?: string) => Promise<void> | void;
  readonly currentUserId?: string;
  readonly siblings?: readonly DemoAsset[];
  readonly hideTrendComparison?: boolean;
}

export function AssetDetailModal({
  asset,
  onClose,
  market = 'cardmarket',
  priceHistory,
  noteDraft,
  onNoteDraftChange,
  onUpdateQty,
  onSaveChanges,
  onRequestRemove,
  mutating = false,
  onNavigateToCollection,
  onConfirmReturn,
  onDenyReturn,
  currentUserId,
  siblings,
  hideTrendComparison = false,
}: AssetDetailModalProps) {
  const [returnNote, setReturnNote] = useState('');
  useEffect(() => {
    setReturnNote('');
  }, [asset?.id, asset?.loan?.id]);
  if (!asset) return null;
  const effectiveSiblings = siblings ?? (asset.kind === 'card' ? getCardGroupArts(asset) : undefined);
  const cardmarketReference = resolveCardmarketArtworkReferenceV10(asset, effectiveSiblings);
  const currentCardmarketPrice = extractAssetAveragePrice(asset, 'cardmarket', priceHistory);
  const currentTcgplayerPrice = extractAssetAveragePrice(asset, 'tcgplayer', priceHistory);
  const isRegular = asset.kind === 'card' && /^(?:standard|base art)$/i.test(asset.variant.trim()) && !isExclusiveCard(asset);
  const regularSibling = (isRegular && effectiveSiblings)
    ? chooseOriginalRegularArt(asset, effectiveSiblings)
    : null;
  const isSameVersionRegular = Boolean(regularSibling && isSameMarketVersion(regularSibling.language, asset.language));
  const isEnglish = (asset.language || 'English').toLowerCase() === 'english';
  const displayCardmarketValue = currentCardmarketPrice > 0 ? formatMoney(currentCardmarketPrice, 'EUR') : cardmarketReference?.displayValue;
  const fallbackTcp = (isSameVersionRegular && isEnglish) ? regularSibling?.quote.tcgplayer ?? null : null;
  const displayTcgplayerValue = currentTcgplayerPrice > 0
    ? formatMoney(currentTcgplayerPrice, 'USD')
    : formatMoney(asset.quote.tcgplayer ?? fallbackTcp, 'USD');
  const hasLivePrice = priceHistory ? extractAssetPriceFromHistory(asset, 'cardmarket', priceHistory) !== null : false;
  const cardmarketDateLabel = (hasLivePrice || asset.pricing?.cardmarket?.trend != null) ? 'Daily market trend' : `${cardmarketReference?.label} · ${marketSourceDate('cardmarket')}`;
  const tcgplayerDateLabel = currentTcgplayerPrice > 0 ? 'Daily market price' : `Daily source snapshot · ${assetUsSourceDate(asset)}`;
  const isSyntheticLoanAsset = Boolean(
    asset.loan && (
      asset.loan.role === 'borrower'
      || asset.id.startsWith('lent-')
      || asset.collectionItemId?.startsWith('borrowed-item-')
    ),
  );
  const isEditable = Boolean(onUpdateQty && onSaveChanges && onRequestRemove) && !isSyntheticLoanAsset;

  const isLender = currentUserId
    ? currentUserId === asset.loan?.lenderId
    : asset.loan?.role === 'lender';
  const hasConfirmedReturn = isLender
    ? Boolean(asset.loan?.lenderReturned)
    : Boolean(asset.loan?.borrowerReturned);
  const peerConfirmedReturn = isLender
    ? Boolean(asset.loan?.borrowerReturned)
    : Boolean(asset.loan?.lenderReturned);
  const isLoanFullyReturned = Boolean(asset.loan?.lenderReturned && asset.loan?.borrowerReturned);

  const originalOwnerLabel = asset.loan
    ? (
        asset.loan.role === 'lender'
          ? (asset.loan.lenderUsername ? `@${asset.loan.lenderUsername}` : (asset.loan.lenderName && asset.loan.lenderName !== 'You' ? asset.loan.lenderName : 'You'))
          : (asset.loan.lenderUsername
            ? `@${asset.loan.lenderUsername}`
            : asset.loan.otherPartyUsername
              ? `@${asset.loan.otherPartyUsername}`
              : (asset.loan.lenderName || asset.loan.otherPartyName))
      )
    : '';
  const counterpartyLabel = asset.loan
    ? (asset.loan.otherPartyUsername ? `@${asset.loan.otherPartyUsername}` : asset.loan.otherPartyName)
    : '';

  const loanBaselineStart = asset.loan && market === 'cardmarket' && asset.loan.lentValueAmount > 0
    ? asset.loan.lentValueAmount
    : undefined;
  const loanCurve = asset.loan
    ? buildMultiPointCurve([asset], market, '1M', priceHistory, new Date(), {
        startDate: asset.loan.lentAt,
        baselineStartValue: loanBaselineStart,
      })
    : null;
  const loanStartPrice = loanCurve?.points[0] ?? 0;
  const loanLatestPrice = loanCurve
    ? (loanCurve.points[loanCurve.observedEndIndex] ?? loanStartPrice)
    : 0;
  const loanWindowTrendPct = loanCurve && loanStartPrice > 0
    ? ((loanLatestPrice - loanStartPrice) / loanStartPrice) * 100
    : (loanCurve && loanStartPrice === 0 && loanLatestPrice === 0 ? 0 : null);

  const eyebrowText = asset.loan
    ? (asset.loan.role === 'lender' ? 'Lent card · Active loan' : 'Borrowed card · Active loan')
    : (isEditable ? 'Private collection item' : 'Holding analysis');

  const isCmActive = market === 'cardmarket';
  const primaryPrice = isCmActive ? displayCardmarketValue : displayTcgplayerValue;
  const primaryLabel = isCmActive
    ? (cardmarketReference?.state === 'exact-low-offer' ? 'Cardmarket lowest offer · EUR' : 'Cardmarket trend · EUR')
    : assetUsSourceLabel(asset);
  const primaryDateLabel = isCmActive ? cardmarketDateLabel : tcgplayerDateLabel;

  const secondaryPrice = isCmActive ? displayTcgplayerValue : displayCardmarketValue;
  const secondaryLabel = isCmActive
    ? assetUsSourceLabel(asset)
    : (cardmarketReference?.state === 'exact-low-offer' ? 'Cardmarket lowest offer · EUR' : 'Cardmarket trend · EUR');
  const secondaryDateLabel = isCmActive ? tcgplayerDateLabel : cardmarketDateLabel;

  const activeUnitPrice = (isCmActive ? currentCardmarketPrice : currentTcgplayerPrice) || (asset.quote[market] ?? 0);

  const loanActionButtons = asset.loan && asset.loan.status === 'active' && onConfirmReturn ? (
    isLender ? (
      <>
        {peerConfirmedReturn && onDenyReturn && (
          <Button
            variant="danger"
            disabled={mutating}
            onClick={() => void onDenyReturn(asset.loan!.id, returnNote)}
            icon="close"
          >
            Deny return
          </Button>
        )}
        <Button
          variant="primary"
          disabled={mutating}
          onClick={() => void onConfirmReturn(asset.loan!.id, returnNote)}
          icon="check"
        >
          {peerConfirmedReturn ? 'Confirm return' : 'Mark as returned'}
        </Button>
      </>
    ) : (
      <Button
        variant={hasConfirmedReturn ? 'secondary' : 'primary'}
        disabled={mutating || hasConfirmedReturn}
        onClick={() => void onConfirmReturn(asset.loan!.id)}
        icon={hasConfirmedReturn ? 'check' : 'refresh'}
      >
        {hasConfirmedReturn ? 'Return confirmed' : 'Returned'}
      </Button>
    )
  ) : null;

  return (
    <Modal
      open={!!asset}
      onClose={onClose}
      title={asset.name}
      eyebrow={eyebrowText}
      wide
    >
      <div className="asset-detail">
        <div className="detail-visual">
          <CardArt asset={asset} size="lg" />
          <div className="catalog-stamp">
            <Icon name="shield" />
            <span>
              <strong>
                {asset.kind === 'sealed'
                  ? asset.imageSourceRelationship === 'contained-unit'
                    ? 'Contents represented'
                    : 'Product image verified'
                  : 'Printing matched'}
              </strong>
              <small>
                Cardmarket product {asset.cardmarketProductId ?? 'unavailable'} · {asset.number ?? asset.productType}
              </small>
            </span>
          </div>
        </div>
        <div className="detail-content">
          <div className="asset-labels">
            <Chip tone="neutral">{asset.rarity}</Chip>
            <Chip tone="gold">{asset.variant}</Chip>
            <Chip tone="blue">{asset.language}</Chip>
            {asset.loan && (
              <Chip tone={asset.loan.role === 'lender' ? 'blue' : 'gold'}>
                {asset.loan.role === 'lender' ? 'Lent card' : 'Borrowed card'}
              </Chip>
            )}
          </div>
          <h3>{asset.set}</h3>
          <p className="detail-number">{asset.number ?? asset.productType} · One Piece Card Game</p>
          {asset.loan && (
            <div className="loan-detail-card">
              <div className="loan-detail-header">
                <span className="loan-party-info">
                  <Icon name={asset.loan.role === 'lender' ? 'trade' : 'refresh'} size={18} />
                  <strong>
                    {asset.loan.role === 'lender' ? 'Lent to' : 'Borrowed from'}{' '}
                    {counterpartyLabel}
                  </strong>
                </span>
                <Chip tone={isLoanFullyReturned ? 'neutral' : peerConfirmedReturn ? 'gold' : 'blue'}>
                  {isLoanFullyReturned
                    ? 'Returned'
                    : peerConfirmedReturn
                      ? 'Peer confirmed return'
                      : 'Active loan'}
                </Chip>
              </div>
              <div className="loan-meta-grid">
                <div>
                  <span>Original owner</span>
                  <strong>{originalOwnerLabel}</strong>
                </div>
                <div>
                  <span>{asset.loan.role === 'lender' ? 'Lent to' : 'Borrower'}</span>
                  <strong>{asset.loan.role === 'lender' ? counterpartyLabel : 'You'}</strong>
                </div>
                <div>
                  <span>{asset.loan.role === 'lender' ? 'Date lent' : 'Date borrowed'}</span>
                  <strong>{new Date(asset.loan.lentAt).toLocaleDateString()}</strong>
                </div>
                <div>
                  <span>Value at loan start</span>
                  <strong>{formatMoney(asset.loan.lentValueAmount, 'EUR')}</strong>
                </div>
              </div>
              <p className="loan-status-instruction">
                {isLender
                  ? (peerConfirmedReturn
                    ? 'The borrower marked this card as returned. Confirm or deny the return below (optional note).'
                    : 'As the lender, you can mark and confirm this card as returned at any time without waiting for the borrower.')
                  : (hasConfirmedReturn
                    ? 'You marked this card as returned. Waiting for the lender to confirm.'
                    : 'Click Returned once you have handed this card back to the owner. The lender can then confirm or deny the return.')}
              </p>
              {asset.loan.lastReturnDecision === 'denied' && (
                <div className="loan-denied-banner" role="status">
                  <strong>Previous return request was denied</strong>
                  {asset.loan.returnNote && <p>{asset.loan.returnNote}</p>}
                </div>
              )}
              {isLender && asset.loan.status === 'active' && (onConfirmReturn || onDenyReturn) && (
                <label className="loan-return-note-box">
                  <span>Return note (optional)</span>
                  <textarea
                    aria-label="Return note"
                    value={returnNote}
                    onChange={(event) => setReturnNote(event.target.value)}
                    placeholder={peerConfirmedReturn
                      ? 'Add a note when confirming or denying return…'
                      : 'Optional note when marking card as returned…'}
                    maxLength={500}
                    rows={2}
                  />
                </label>
              )}
            </div>
          )}
          {asset.kind === 'sealed' && asset.imageSourceRelationship === 'contained-unit' && (
            <p className="reference-note">
              <Icon name="box" />This is the real corresponding contained product, not a photo of the outer case.
            </p>
          )}
          {asset.kind === 'sealed' && asset.imageSourceRelationship === 'english-edition' && (
            <p className="reference-note">
              <Icon name="box" />Showing corresponding English edition packaging artwork.
            </p>
          )}
          <div className="detail-prices">
            <div className="detail-price-box active-market-box">
              <span className="price-source-heading">
                <span>{primaryLabel}</span>
                <span className="active-market-tag">Active market</span>
              </span>
              <strong>{primaryPrice}</strong>
              <small>{primaryDateLabel}</small>
            </div>
            <div className="detail-price-box secondary-market-box">
              <span className="price-source-heading">
                <span>{secondaryLabel}</span>
                <span className="secondary-market-tag">Cross-market</span>
              </span>
              <strong>{secondaryPrice}</strong>
              <small>{secondaryDateLabel}</small>
            </div>
          </div>
          {asset.cardmarketPriceState && asset.cardmarketPriceState !== 'available' && (
            <p className="reference-note">
              <Icon name="info" />
              {asset.cardmarketPriceReason ?? 'Cardmarket price unavailable for this printing.'}
              {asset.sourceUpdatedAt?.cardmarket && (
                <> Since {new Date(asset.sourceUpdatedAt.cardmarket).toLocaleDateString()}.</>
              )}
            </p>
          )}
          <div className="market-links-bar">
            <span>Marketplace links:</span>
            <a
              href={cardmarketProductUrl(asset)}
              target="_blank"
              rel="noopener noreferrer"
              className="market-external-btn"
            >
              <span>View on Cardmarket</span>
              <Icon name="external-link" size={12} />
            </a>
            <a
              href={tcgplayerProductUrl(asset)}
              target="_blank"
              rel="noopener noreferrer"
              className="market-external-btn"
            >
              <span>View on TCGplayer</span>
              <Icon name="external-link" size={12} />
            </a>
          </div>
          {!hideTrendComparison && (
            <div className="detail-chart">
              <header>
                <div>
                  <strong>{asset.loan ? 'Loan 1-month price window' : 'Trend comparison'}</strong>
                  <small>
                    {asset.loan
                      ? `1-month window from ${new Date(asset.loan.lentAt).toLocaleDateString()}`
                      : 'Current trend vs 30-day rolling average'}
                  </small>
                </div>
                <Trend value={asset.loan ? loanWindowTrendPct : asset.change[market]['1M']} />
              </header>
              <PriceChart
                assets={[asset]}
                market={market}
                period="1M"
                priceHistory={priceHistory}
                startDate={asset.loan?.lentAt}
                baselineStartValue={loanBaselineStart}
              />
            </div>
          )}
          <dl className="detail-facts">
            <div>
              <dt>Condition</dt>
              <dd>{asset.condition}</dd>
            </div>
            <div>
              <dt>First added</dt>
              <dd>{new Date(asset.addedAt).toLocaleDateString()}</dd>
            </div>
            <div>
              <dt>Purchase price</dt>
              <dd>{asset.purchasePrice ? formatMoney(asset.purchasePrice, asset.purchaseCurrency ?? currencyFor(market)) : 'Not recorded'}</dd>
            </div>
            <div>
              <dt>Unit market reference</dt>
              <dd>{formatMoney(activeUnitPrice > 0 ? activeUnitPrice : null, market)}</dd>
            </div>
            <div>
              <dt>Portfolio contribution</dt>
              <dd>{formatMoney(activeUnitPrice > 0 ? activeUnitPrice * asset.quantity : null, market)}</dd>
            </div>
            <div>
              <dt>Acquisition captures</dt>
              <dd>{asset.acquisitionLots?.length ?? 0}</dd>
            </div>
            <div>
              <dt>Value when added</dt>
              <dd>
                {initialAcquisition(asset)
                  ? `${formatMoney(initialAcquisition(asset)?.quoteAtAdd.cardmarket ?? null, 'EUR')} / ${formatMoney(initialAcquisition(asset)?.quoteAtAdd.tcgplayer ?? null, 'USD')}`
                  : 'Awaiting first account capture'}
              </dd>
            </div>
            {Boolean(asset.acquisitionLots && asset.acquisitionLots.length > 1) && (
              <div>
                <dt>Latest captured value</dt>
                <dd>
                  {`${formatMoney(latestAcquisition(asset)?.quoteAtAdd.cardmarket ?? null, 'EUR')} / ${formatMoney(latestAcquisition(asset)?.quoteAtAdd.tcgplayer ?? null, 'USD')}`}
                </dd>
              </div>
            )}
            {asset.loan && (
              <>
                <div>
                  <dt>Original owner</dt>
                  <dd>{originalOwnerLabel}</dd>
                </div>
                <div>
                  <dt>{asset.loan.role === 'lender' ? 'Date lent' : 'Date borrowed'}</dt>
                  <dd>{new Date(asset.loan.lentAt).toLocaleDateString()}</dd>
                </div>
                <div>
                  <dt>Value at loan start</dt>
                  <dd>{formatMoney(asset.loan.lentValueAmount, 'EUR')}</dd>
                </div>
              </>
            )}
          </dl>
          {isEditable ? (
            <>
              <div className="private-note">
                <Icon name="lock" />
                <span>
                  <strong>Private note</strong>
                  <textarea
                    aria-label="Private note"
                    value={noteDraft ?? ''}
                    onChange={(event) => onNoteDraftChange?.(event.target.value)}
                    placeholder="Storage location, provenance, grading notes…"
                    maxLength={300}
                  />
                </span>
              </div>
              {!asset.loan && (
                <div className="quantity-editor">
                  <span>
                    <strong>Quantity</strong>
                    <small>{asset.catalogArchived ? 'Archived item · decrease or remove only' : 'Update copies held'}</small>
                  </span>
                  <div>
                    <Button variant="secondary" size="icon" disabled={mutating} onClick={() => void onUpdateQty?.(asset, -1)} aria-label="Decrease quantity">−</Button>
                    <strong>{asset.quantity}</strong>
                    <Button variant="secondary" size="icon" disabled={mutating || asset.catalogArchived} onClick={() => void onUpdateQty?.(asset, 1)} aria-label={asset.catalogArchived ? 'Archived items cannot be increased' : 'Increase quantity'}>+</Button>
                  </div>
                </div>
              )}
              <div className="modal-actions">
                {loanActionButtons}
                {!asset.loan && (
                  <Button variant="danger" disabled={mutating} onClick={() => onRequestRemove?.(asset)} icon="trash">Remove</Button>
                )}
                <Button disabled={mutating} onClick={() => void onSaveChanges?.()} icon="edit">Save changes</Button>
              </div>
            </>
          ) : (
            <>
              {asset.note && (
                <div className="private-note">
                  <Icon name="lock" />
                  <span>
                    <strong>Private note</strong>
                    <p>{asset.note}</p>
                  </span>
                </div>
              )}
              <div className="modal-actions">
                {loanActionButtons}
                <Button variant="secondary" onClick={onClose}>Close</Button>
                {onNavigateToCollection && (
                  <Button onClick={onNavigateToCollection} icon="collection">Open in collection</Button>
                )}
              </div>
            </>
          )}
        </div>
      </div>
    </Modal>
  );
}
