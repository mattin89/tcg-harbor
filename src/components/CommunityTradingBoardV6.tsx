import { useEffect, useMemo, useState, type FormEvent } from 'react';
import type { DemoAsset, Market, Store } from '../data/demo';
import { catalogAssets } from '../data/demo';
import { extractAssetAveragePrice, type UserCardPriceHistory } from '../domain/cardPriceHistory';
import {
  availableTradeQuantityV8,
  initialsV6,
  tradeActionLabelV6,
  type CommunityTradeDraftV6,
  type CommunityTradeExchangeModeV6,
  type CommunityTradePostKindV6,
  type CommunityTradePostV6,
  type CommunityTradeStatusV6,
  type LendingOfferSummary,
} from '../domain/communityTradingV6';
import type { ProductionCommunityTradingRuntimeV6 } from '../services/supabase/useProductionCommunityTradingV6';
import type { ProductionDirectMessagesRuntimeV2 } from '../services/supabase/useProductionDirectMessagesV2';
import { AssetDetailModal } from './AssetDetailModal';
import { CommunityTradeCreateModalV9 } from './CommunityTradeCreateModalV9';
import { Icon } from './Icon';
import { Avatar, Button, CardArt, Chip, EmptyState, Modal, Segmented } from './ui';
import '../styles-community-trading-v6.css';

interface CommunityBasePropsV6 {
  readonly stores: readonly Store[];
  readonly runtime: ProductionCommunityTradingRuntimeV6;
  readonly collectionAssets: readonly DemoAsset[];
  readonly navigate: (path: string) => void;
  readonly notify: (message: string) => void;
}

export interface ProductionCommunityTradingBoardV6Props extends CommunityBasePropsV6 {
  readonly communityId: string;
  readonly market?: Market;
  readonly priceHistory?: UserCardPriceHistory;
  readonly directMessagesRuntime?: ProductionDirectMessagesRuntimeV2;
  readonly targetPostId?: string;
}

function supportedCardsV6(assets: readonly DemoAsset[]): DemoAsset[] {
  return assets.filter((asset) => asset.kind === 'card' && asset.language.toLowerCase() !== 'german');
}

function assetForV6(assetId: string | null, collection: readonly DemoAsset[]): DemoAsset | null {
  if (!assetId) return null;
  return collection.find((asset) => asset.id === assetId || asset.catalogId === assetId)
    ?? catalogAssets.find((asset) => asset.id === assetId)
    ?? null;
}

function dateLabelV6(value: string): string {
  const date = new Date(value);
  if (!Number.isFinite(date.getTime())) return '';
  return new Intl.DateTimeFormat('en-GB', {
    day: 'numeric',
    month: 'short',
    hour: '2-digit',
    minute: '2-digit',
  }).format(date);
}

function conditionLabelV6(value: string): string {
  return value.split('_').map((part) => `${part.slice(0, 1).toUpperCase()}${part.slice(1)}`).join(' ');
}

export function ProductionCommunitiesPageV6({
  stores,
  runtime,
  collectionAssets,
  navigate,
  notify,
}: CommunityBasePropsV6) {
  const joined = stores.filter((store) => runtime.isMember(store.communityId));
  const open = stores.filter((store) => (
    store.communityId
    && store.communityJoinMode === 'open'
    && !runtime.isMember(store.communityId)
  ));
  const join = async (store: Store) => {
    if (!store.communityId) return;
    try {
      const outcome = await runtime.joinOpen(store.communityId);
      notify(outcome === 'already_member' ? 'You are already a member' : `Welcome to ${store.communityName ?? store.name}`);
      navigate(`/communities/${store.communityId}`);
    } catch (reason) {
      notify(reason instanceof Error ? reason.message : 'The community could not be joined.');
    }
  };

  return <div className="page production-communities-v6">
    <section className="community-v6-intro">
      <span><Icon name="users" size={26}/></span>
      <div><p className="eyebrow">Account-scoped communities</p><h2>Your local trading tables</h2><p>Only cards deliberately included in a post are public to that community. Your full collection stays private.</p></div>
      <Button onClick={() => navigate('/stores')} variant="secondary" icon="store">Browse stores</Button>
    </section>
    {runtime.loading ? <EmptyState icon="refresh" title="Loading your communities" detail="Checking your active memberships and trade boards…"/>
      : runtime.error ? <EmptyState icon="info" title="Communities need attention" detail={runtime.error} action={<Button onClick={() => void runtime.refresh()} icon="refresh">Try again</Button>}/>
      : joined.length === 0 ? <EmptyState icon="users" title="No joined communities yet" detail="The Dresden test community below can be joined directly—no QR scan is required."/>
      : <section><div className="section-heading"><div><p className="eyebrow">Memberships</p><h2>Joined communities</h2></div><Chip tone="positive">{joined.length} active</Chip></div><div className="community-v6-grid">{joined.map((store) => {
        const openPosts = runtime.posts.filter((post) => post.communityId === store.communityId && post.status === 'open').length;
        return <article className="panel community-v6-card" key={store.id}><span className={`community-v6-mark store-${store.accent}`}><Icon name="users" size={25}/></span><div><Chip tone="positive"><Icon name="shield" size={13}/>Active member</Chip><h3>{store.communityName ?? store.name}</h3><p><Icon name="map" size={14}/>{store.address}</p><small>{openPosts} open trade {openPosts === 1 ? 'post' : 'posts'} · collection stays private</small></div><Button onClick={() => navigate(`/communities/${store.communityId}`)} variant="secondary">Open board <Icon name="chevron"/></Button></article>;
      })}</div></section>}
    {open.length > 0 && <section><div className="section-heading"><div><p className="eyebrow">Open test spaces</p><h2>Join without a QR code</h2></div></div><div className="community-v6-grid">{open.map((store) => <article className="panel community-v6-card is-open" key={store.id}><span className={`community-v6-mark store-${store.accent}`}><Icon name="trade" size={25}/></span><div><Chip tone="gold">Open test community</Chip><h3>{store.communityName ?? store.name}</h3><p><Icon name="map" size={14}/>{store.address}</p><small>Test offering, wanted-card, purchase, giveaway, and trade posts.</small></div><Button disabled={runtime.mutating} onClick={() => void join(store)}>Join community</Button></article>)}</div></section>}
    <section className="community-v6-safety"><Icon name="shield"/><div><strong>Trades are community discovery posts</strong><p>Inspect cards and agree on final terms directly. TCG Harbor does not process payments or guarantee condition, ownership, or price fairness.</p></div></section>
  </div>;
}

export function ProductionCommunityTradingBoardV6({
  communityId,
  stores,
  runtime,
  collectionAssets,
  navigate,
  notify,
  market = 'cardmarket',
  priceHistory,
  directMessagesRuntime,
  targetPostId,
}: ProductionCommunityTradingBoardV6Props) {
  const store = stores.find((candidate) => candidate.communityId === communityId);
  const [createOpen, setCreateOpen] = useState(false);
  const [inspectAsset, setInspectAsset] = useState<DemoAsset | null>(null);
  const [contactingPostId, setContactingPostId] = useState<string | null>(null);
  const [status, setStatus] = useState<CommunityTradeStatusV6 | 'active' | 'all'>('active');
  const [query, setQuery] = useState('');

  const effectiveTargetPostId = targetPostId || (() => {
    if (typeof window === 'undefined') return undefined;
    const urlParams = new URLSearchParams(window.location.search);
    const fromQuery = urlParams.get('post');
    if (fromQuery) return fromQuery;
    const hash = window.location.hash;
    if (hash.startsWith('#trade-post-')) return hash.replace('#trade-post-', '');
    return undefined;
  })();

  const [highlightedPostId, setHighlightedPostId] = useState<string | null>(effectiveTargetPostId ?? null);

  useEffect(() => {
    if (effectiveTargetPostId) {
      setHighlightedPostId(effectiveTargetPostId);
    }
  }, [effectiveTargetPostId]);

  useEffect(() => {
    if (!effectiveTargetPostId || runtime.loading) return;
    const targetPost = runtime.posts.find((p) => p.id === effectiveTargetPostId && p.communityId === communityId);
    if (targetPost && targetPost.status !== 'open' && targetPost.status !== 'discussing') {
      setStatus('all');
    }
  }, [effectiveTargetPostId, runtime.loading, runtime.posts, communityId]);

  useEffect(() => {
    if (!effectiveTargetPostId || runtime.loading) return;
    const timer = setTimeout(() => {
      const element = document.getElementById(`trade-post-${effectiveTargetPostId}`);
      if (element) {
        element.scrollIntoView({ behavior: 'smooth', block: 'center' });
      }
    }, 200);
    const unhighlightTimer = setTimeout(() => {
      setHighlightedPostId(null);
    }, 4500);
    return () => {
      clearTimeout(timer);
      clearTimeout(unhighlightTimer);
    };
  }, [effectiveTargetPostId, runtime.loading, status]);

  const historicalPostCount = runtime.posts.filter((post) => (
    post.communityId === communityId
    && (post.status === 'completed' || post.status === 'closed')
  )).length;
  const posts = useMemo(() => runtime.posts.filter((post) => (
    post.communityId === communityId
    && (
      status === 'all'
      || (status === 'active' && (post.status === 'open' || post.status === 'discussing'))
      || post.status === status
    )
    && (!query.trim() || (() => {
      const primary = assetForV6(post.primaryAssetId, collectionAssets);
      const specific = assetForV6(post.specificAssetId, collectionAssets);
      return `${primary?.name ?? ''} ${primary?.number ?? ''} ${specific?.name ?? ''} ${specific?.number ?? ''}`
        .toLocaleLowerCase('en-US')
        .includes(query.trim().toLocaleLowerCase('en-US'));
    })())
  )), [collectionAssets, communityId, query, runtime.posts, status]);

  const join = async () => {
    if (!store?.communityId || store.communityJoinMode !== 'open') return;
    try {
      await runtime.joinOpen(store.communityId);
      notify(`Welcome to ${store.communityName ?? store.name}`);
    } catch (reason) {
      notify(reason instanceof Error ? reason.message : 'The community could not be joined.');
    }
  };
  const updateStatus = async (postId: string, next: CommunityTradeStatusV6) => {
    try {
      await runtime.setStatus(postId, next);
      notify(`Trade post marked ${next}.`);
    } catch (reason) {
      notify(reason instanceof Error ? reason.message : 'The trade status could not be updated.');
    }
  };

  const handleContactAuthor = async (post: CommunityTradePostV6, customMessage?: string) => {
    const authorTag = post.authorUsername
      ? `@${post.authorUsername}`
      : (post.authorName && post.authorName !== 'Trader' ? post.authorName : 'trader');
    const primary = assetForV6(post.primaryAssetId, collectionAssets);
    const cardTitle = primary ? `${primary.name} (${primary.number ?? primary.variant ?? ''})` : 'Card';
    const direction = post.postKind === 'offering_card' ? 'offer' : 'wanted';
    const communityName = store?.communityName ?? store?.name ?? 'Community';
    const postUrl = `/communities/${communityId}?post=${post.id}#trade-post-${post.id}`;
    const postRef = `${post.postKind === 'offering_card' ? 'Offer' : 'Wanted'}: ${cardTitle} · ${communityName} · Post by ${authorTag}`;
    const defaultDraft = customMessage
      ? `Hi ${authorTag}, [regarding your ${direction} post for ${cardTitle} in ${communityName}](${postUrl}): ${customMessage}`
      : `Hi ${authorTag}, [regarding your ${direction} post for ${cardTitle} in ${communityName}](${postUrl}): `;

    setContactingPostId(post.id);
    try {
      if (directMessagesRuntime) {
        const conversationId = await directMessagesRuntime.createConversation(post.authorId, communityId);
        if (conversationId) {
          navigate(`/messages/${conversationId}?ref=${encodeURIComponent(postRef)}&draft=${encodeURIComponent(defaultDraft)}&postUrl=${encodeURIComponent(postUrl)}`);
          return;
        }
      }
      navigate(`/messages?ref=${encodeURIComponent(postRef)}&draft=${encodeURIComponent(defaultDraft)}&postUrl=${encodeURIComponent(postUrl)}`);
    } catch (reason) {
      notify(reason instanceof Error ? reason.message : 'Could not open conversation with this member.');
    } finally {
      setContactingPostId(null);
    }
  };

  const handleOfferToLend = async (post: CommunityTradePostV6) => {
    try {
      const primary = assetForV6(post.primaryAssetId, collectionAssets);
      const ownedMatch = collectionAssets.find((a) => (
        a.kind === 'card'
        && !a.loan
        && (a.catalogId === post.primaryAssetId || a.id === post.primaryAssetId)
      )) ?? collectionAssets.find((a) => (
        a.kind === 'card'
        && !a.loan
        && Boolean(primary && a.name === primary.name && a.setCode === primary.setCode && a.number === primary.number)
      ));
      await runtime.offerToLend(post.id, ownedMatch?.collectionItemId);
      notify('Your offer to lend this card has been sent to the player.');
    } catch (reason) {
      notify(reason instanceof Error ? reason.message : 'Could not submit lending offer.');
    }
  };

  const handleAcceptLoan = async (post: CommunityTradePostV6, offer: LendingOfferSummary) => {
    try {
      const primary = assetForV6(post.primaryAssetId, collectionAssets);
      const averagePrice = primary ? extractAssetAveragePrice(primary, 'cardmarket', priceHistory) : 0;
      const value = averagePrice > 0
        ? averagePrice
        : (primary?.quote.cardmarket ?? primary?.pricing?.cardmarket?.trend ?? primary?.pricing?.cardmarket?.low ?? 0);
      await runtime.acceptLendingOffer(offer.id, post.id, value);
      notify(`Loan confirmed with @${offer.lenderUsername ?? offer.lenderName}! Card added to your Borrowed collection.`);
    } catch (reason) {
      notify(reason instanceof Error ? reason.message : 'Could not accept loan.');
    }
  };

  if (!store) return <div className="page"><EmptyState icon="store" title="Community not found" detail="This community is unavailable or its store is no longer approved." action={<Button onClick={() => navigate('/stores')}>Back to stores</Button>}/></div>;
  if (!runtime.isMember(communityId)) {
    return <div className="page community-v6-locked"><button className="back-link" onClick={() => navigate(`/stores/${store.id}`)}><Icon name="chevron"/>Back to store</button><section className="panel"><span><Icon name={store.communityJoinMode === 'open' ? 'users' : 'lock'} size={34}/></span><p className="eyebrow">{store.communityJoinMode === 'open' ? 'Open test community' : 'Members only'}</p><h2>{store.communityName ?? store.name}</h2><p>{store.communityJoinMode === 'open' ? 'This Dresden test community is open to every signed-in player. Join directly to create real account-scoped trade posts.' : 'Visit the physical store and scan its current QR code to join.'}</p>{store.communityJoinMode === 'open' ? <Button disabled={runtime.mutating} onClick={() => void join()} icon="users">Join without QR</Button> : <Button onClick={() => navigate('/scan')} icon="scan">Open scanner</Button>}</section></div>;
  }

  return <div className="page community-trading-v6">
    <button className="back-link" onClick={() => navigate('/communities')}><Icon name="chevron"/>All communities</button>
    <section className={`community-v6-header store-${store.accent}`}><span className="community-v6-header-mark"><Icon name="trade" size={30}/></span><div><div><Chip tone="positive"><Icon name="shield" size={13}/>Active member</Chip><Chip tone="positive"><span className="live-pulse"/>Live trade feed</Chip>{store.communityJoinMode === 'open' && <Chip tone="gold">Open test community</Chip>}</div><h2>{store.communityName ?? store.name}</h2><p>{store.address} · exact-printing card posts</p></div><Button onClick={() => setCreateOpen(true)} icon="plus">Create post</Button></section>
    <section className="community-v6-toolbar"><label className="search-field"><Icon name="search"/><input value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Search offered or wanted card" /></label><label className="select-field"><span>Status</span><select value={status} onChange={(event) => setStatus(event.target.value as CommunityTradeStatusV6 | 'active' | 'all')}><option value="active">Active trades</option><option value="all">All posts</option><option value="open">Open</option><option value="discussing">Discussing</option><option value="completed">Completed</option><option value="closed">Closed</option></select></label></section>
    <div className="community-v6-explainer"><Icon name="info"/><p><strong>Four clear choices on either side.</strong> Ask or offer money, accept any card, name a specific card, or stay open to any action. An asking price of €0 is displayed as a free giveaway.</p></div>
    {status === 'active' && historicalPostCount > 0 && <button type="button" className="community-trade-history-v8" onClick={() => setStatus('all')}><Icon name="clock"/><span><strong>{historicalPostCount} past {historicalPostCount === 1 ? 'trade' : 'trades'} kept in history</strong><small>Completed and closed posts do not reserve cards. View history</small></span><Icon name="chevron"/></button>}
    {runtime.loading ? <EmptyState icon="refresh" title="Loading trade board" detail="Retrieving member-only posts…"/>
      : runtime.error ? <EmptyState icon="info" title="Trade board needs attention" detail={runtime.error} action={<Button onClick={() => void runtime.refresh()} icon="refresh">Try again</Button>}/>
      : posts.length === 0 ? <EmptyState icon="trade" title="No matching posts" detail={status === 'active' && historicalPostCount > 0 ? 'There are no active trades. Completed and closed posts remain available in history.' : 'Create the first offer or wanted-card post for this community.'} action={<Button onClick={() => status === 'active' && historicalPostCount > 0 ? setStatus('all') : setCreateOpen(true)}>{status === 'active' && historicalPostCount > 0 ? 'View history' : 'Create post'}</Button>}/>
      : <div className="community-trade-grid-v6">{posts.map((post) => (
          <CommunityTradeCardV6
            key={post.id}
            post={post}
            collectionAssets={collectionAssets}
            mutating={runtime.mutating}
            onStatus={updateStatus}
            onInspectAsset={setInspectAsset}
            onContactAuthor={handleContactAuthor}
            onOfferToLend={handleOfferToLend}
            onAcceptLoan={handleAcceptLoan}
            isContacting={contactingPostId === post.id}
            isHighlighted={highlightedPostId === post.id}
          />
        ))}</div>}
    <CommunityTradeCreateModalV9
      open={createOpen}
      onClose={() => {
        setCreateOpen(false);
        runtime.clearError();
      }}
      communityId={communityId}
      collectionAssets={collectionAssets}
      runtime={runtime}
      notify={notify}
    />
    {inspectAsset && (
      <AssetDetailModal
        asset={inspectAsset}
        onClose={() => setInspectAsset(null)}
        market={market}
        priceHistory={priceHistory}
      />
    )}
  </div>;
}

function CommunityTradeCardV6({
  post,
  collectionAssets,
  mutating,
  onStatus,
  onInspectAsset,
  onContactAuthor,
  onOfferToLend,
  onAcceptLoan,
  isContacting = false,
  isHighlighted = false,
}: {
  readonly post: CommunityTradePostV6;
  readonly collectionAssets: readonly DemoAsset[];
  readonly mutating: boolean;
  readonly onStatus: (postId: string, status: CommunityTradeStatusV6) => Promise<void>;
  readonly onInspectAsset: (asset: DemoAsset) => void;
  readonly onContactAuthor: (post: CommunityTradePostV6, customMessage?: string) => Promise<void> | void;
  readonly onOfferToLend?: (post: CommunityTradePostV6) => Promise<void> | void;
  readonly onAcceptLoan?: (post: CommunityTradePostV6, offer: LendingOfferSummary) => Promise<void> | void;
  readonly isContacting?: boolean;
  readonly isHighlighted?: boolean;
}) {
  const [counterOfferDraft, setCounterOfferDraft] = useState('');
  const primary = assetForV6(post.primaryAssetId, collectionAssets);
  const specific = assetForV6(post.specificAssetId, collectionAssets);
  if (!primary) return null;
  const condition = conditionLabelV6(post.condition);
  const authorDisplay = post.authorUsername ? `@${post.authorUsername}` : post.authorName;

  return (
    <article
      className={`panel community-trade-card-v6 ${isHighlighted ? 'community-trade-card-highlighted' : ''}`}
      id={`trade-post-${post.id}`}
    >
      <header>
        <Avatar initials={post.authorInitials} size="sm" />
        <span>
          <strong className="trade-author-name">{authorDisplay}</strong>
          <small>{dateLabelV6(post.createdAt)} · {post.own ? 'Your post' : 'Community member'}</small>
        </span>
        <div className="trade-card-status-cluster">
          <Chip tone={post.status === 'open' ? 'positive' : post.status === 'discussing' ? 'gold' : 'neutral'}>
            {conditionLabelV6(post.status)}
          </Chip>
          {post.allowNegotiation !== false ? (
            <Chip tone="blue">Negotiable</Chip>
          ) : (
            <Chip tone="neutral">Firm terms</Chip>
          )}
        </div>
      </header>

      <div className="community-trade-direction-v6">
        <p className={`eyebrow ${post.postKind === 'offering_card' ? 'offering' : post.postKind === 'borrow_card' ? 'borrowing' : 'looking'}`}>
          <Icon name={post.postKind === 'offering_card' ? 'arrow-up' : post.postKind === 'borrow_card' ? 'refresh' : 'search'} />
          {post.postKind === 'offering_card' ? 'Offering' : post.postKind === 'borrow_card' ? 'Borrow request' : 'Looking for'}
        </p>
        <button
          type="button"
          className="community-trade-card-inspect-btn"
          onClick={() => onInspectAsset(primary)}
          title="Click to view card profile and live market prices"
          aria-label={`View card profile for ${primary.name}`}
        >
          <div className="community-trade-primary-v6">
            <CardArt asset={primary} size="md" />
            <span>
              <strong>{primary.name}</strong>
              <small>{primary.number} · {primary.setCode} · {primary.variant}</small>
              <em>{condition} · {post.language} · Qty {post.quantity}</em>
              <span className="inspect-card-prompt">
                <Icon name="search" size={12} />
                <span>Card profile & prices</span>
              </span>
            </span>
          </div>
        </button>
      </div>

      <div className="community-trade-terms-v6">
        <span>
          <Icon name={post.postKind === 'borrow_card' ? 'refresh' : post.exchangeMode === 'money' ? 'chart' : post.exchangeMode === 'open' ? 'sparkle' : 'trade'} />
        </span>
        <div>
          <small>{post.postKind === 'offering_card' ? 'Requested in return' : post.postKind === 'borrow_card' ? 'Borrowing terms' : 'Available action'}</small>
          <strong>{tradeActionLabelV6(post)}</strong>
          {post.postKind === 'borrow_card' && (
            <small className="borrow-note-hint">Open to offers from any member who owns this card.</small>
          )}
          {specific && (
            <button
              type="button"
              className="community-trade-specific-inspect-btn"
              onClick={() => onInspectAsset(specific)}
              title="Click to view card profile and live market prices"
              aria-label={`View card profile for ${specific.name}`}
            >
              <CardArt asset={specific} size="xs" />
              <span>
                <strong>{specific.name}</strong>
                <small>{specific.number} · {specific.variant}</small>
                <span className="inspect-specific-prompt">Card profile</span>
              </span>
            </button>
          )}
        </div>
      </div>

      {post.notes && <p className="community-trade-note-v6">“{post.notes}”</p>}

      {post.postKind === 'borrow_card' && (
        <div className="community-lending-offers-panel">
          <header className="lending-offers-header">
            <Icon name="refresh" size={14} />
            <span><strong>Offers to lend ({post.lendingOffers?.length ?? 0})</strong></span>
          </header>
          {(!post.lendingOffers || post.lendingOffers.length === 0) ? (
            <p className="no-offers-note">
              <Icon name="info" size={13} />
              Waiting for community members to volunteer. The post stays open until you select a lender.
            </p>
          ) : (
            <ul className="lending-offers-list">
              {post.lendingOffers.map((offer) => (
                <li key={offer.id} className="lending-offer-item">
                  <div className="lending-offer-info">
                    <Avatar initials={initialsV6(offer.lenderUsername ?? offer.lenderName)} size="sm" />
                    <span>
                      <strong>@{offer.lenderUsername ?? offer.lenderName}</strong>
                      <small>Offered {dateLabelV6(offer.createdAt)}</small>
                    </span>
                  </div>
                  {post.own && post.status === 'open' && (
                    <Button
                      size="sm"
                      disabled={mutating}
                      onClick={() => void onAcceptLoan?.(post, offer)}
                      icon="check"
                    >
                      Accept loan
                    </Button>
                  )}
                  {offer.status === 'accepted' && (
                    <Chip tone="positive">Loan accepted</Chip>
                  )}
                </li>
              ))}
            </ul>
          )}
        </div>
      )}

      {post.allowNegotiation !== false && !post.own && post.postKind !== 'borrow_card' && (
        <div className="community-trade-negotiation-box">
          <div className="negotiation-box-heading">
            <Icon name="sparkle" size={14} />
            <span><strong>Propose counter-offer or alternative</strong></span>
          </div>
          <div className="negotiation-box-input-group">
            <input
              type="text"
              placeholder="e.g. Can offer €35 or trade with OP05-119 instead…"
              value={counterOfferDraft}
              onChange={(event) => setCounterOfferDraft(event.target.value)}
              maxLength={300}
              aria-label="Counter-offer proposal"
            />
            <Button
              size="sm"
              disabled={isContacting || !counterOfferDraft.trim()}
              onClick={() => {
                if (!counterOfferDraft.trim()) return;
                void onContactAuthor(post, counterOfferDraft.trim());
              }}
              icon="send"
            >
              Propose in private
            </Button>
          </div>
          <small className="negotiation-box-hint">
            Opens private chat with {authorDisplay} referencing this post.
          </small>
        </div>
      )}

      <footer>
        <span><Icon name="map" />Meet at the approved community location</span>
        {post.own && post.status !== 'completed' && post.status !== 'closed' && (
          <div>
            <Button variant="ghost" size="sm" disabled={mutating} onClick={() => void onStatus(post.id, 'closed')}>
              Close
            </Button>
            <Button variant="secondary" size="sm" disabled={mutating} onClick={() => void onStatus(post.id, 'completed')}>
              Mark complete
            </Button>
          </div>
        )}
        {!post.own && post.postKind === 'borrow_card' && post.status === 'open' && (
          post.lendingOffers?.some((o) => o.lenderUsername === 'you' || o.lenderName === 'You') ? (
            <Chip tone="positive"><Icon name="check" size={13} /> You offered to lend</Chip>
          ) : (
            <Button
              variant="secondary"
              size="sm"
              disabled={mutating}
              onClick={() => void onOfferToLend?.(post)}
              icon="cards"
            >
              I can lend this card
            </Button>
          )
        )}
        {!post.own && (
          <Button
            variant="secondary"
            size="sm"
            disabled={isContacting}
            onClick={() => void onContactAuthor(post)}
            icon="message"
          >
            Message {authorDisplay}
          </Button>
        )}
      </footer>
    </article>
  );
}

function CommunityTradeCreateModalV6({
  open,
  onClose,
  communityId,
  collectionAssets,
  runtime,
  notify,
}: {
  readonly open: boolean;
  readonly onClose: () => void;
  readonly communityId: string;
  readonly collectionAssets: readonly DemoAsset[];
  readonly runtime: ProductionCommunityTradingRuntimeV6;
  readonly notify: (message: string) => void;
}) {
  const ownedCards = useMemo(() => supportedCardsV6(collectionAssets), [collectionAssets]);
  const availableOwnedCards = useMemo(() => ownedCards.filter((asset) => (
    availableTradeQuantityV8(asset.quantity, asset.collectionItemId, runtime.posts) > 0
  )), [ownedCards, runtime.posts]);
  const allCards = useMemo(() => supportedCardsV6(catalogAssets), []);
  const [postKind, setPostKind] = useState<CommunityTradePostKindV6>('offering_card');
  const [exchangeMode, setExchangeMode] = useState<CommunityTradeExchangeModeV6>('money');
  const [primaryId, setPrimaryId] = useState('');
  const [specificId, setSpecificId] = useState('');
  const [quantity, setQuantity] = useState(1);
  const [condition, setCondition] = useState<CommunityTradeDraftV6['desiredCondition']>('near_mint');
  const [amount, setAmount] = useState('');
  const [notes, setNotes] = useState('');
  const [error, setError] = useState('');

  useEffect(() => {
    const source = postKind === 'offering_card' ? availableOwnedCards : allCards;
    setPrimaryId((current) => source.some((asset) => asset.id === current) ? current : source[0]?.id ?? '');
    setSpecificId('');
    setQuantity(1);
    setError('');
  }, [allCards, availableOwnedCards, postKind]);
  useEffect(() => {
    if (exchangeMode !== 'specific_card') setSpecificId('');
    if (exchangeMode !== 'money') setAmount('');
    setError('');
  }, [exchangeMode]);

  const primarySource = postKind === 'offering_card' ? availableOwnedCards : allCards;
  const specificSource = postKind === 'offering_card' ? allCards : availableOwnedCards;
  const primary = primarySource.find((asset) => asset.id === primaryId) ?? null;
  const specific = specificSource.find((asset) => asset.id === specificId) ?? null;
  const primaryAvailableQuantity = primary && postKind === 'offering_card'
    ? availableTradeQuantityV8(primary.quantity, primary.collectionItemId, runtime.posts)
    : 100;
  const maximumQuantity = postKind === 'offering_card'
    ? Math.max(primaryAvailableQuantity, 1)
    : 100;

  const submit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setError('');
    try {
      await runtime.create({
        communityId,
        postKind,
        exchangeMode,
        primaryAssetId: primaryId,
        specificAssetId: exchangeMode === 'specific_card' ? specificId : undefined,
        quantity,
        desiredCondition: condition,
        cashAmountEuros: exchangeMode === 'money' ? amount : undefined,
        notes,
      }, collectionAssets, catalogAssets);
      onClose();
      notify(postKind === 'offering_card' ? 'Card offer published.' : 'Wanted-card post published.');
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'The post could not be created.');
    }
  };

  return <Modal open={open} onClose={onClose} title="Create a community card post" eyebrow="Exact card printing · account protected" wide><form className="community-trade-form-v6" onSubmit={submit}><Segmented label="Post direction" value={postKind} onChange={setPostKind} options={[{ value: 'offering_card', label: 'I am offering a card', icon: 'arrow-up' }, { value: 'seeking_card', label: 'I am looking for a card', icon: 'search' }]}/><section className="community-trade-form-section-v6"><p className={`eyebrow ${postKind === 'offering_card' ? 'offering' : 'looking'}`}>{postKind === 'offering_card' ? 'Card from your collection' : 'Card you want'}</p>{postKind === 'offering_card' && availableOwnedCards.length === 0 ? <div className="community-trade-empty-v6"><Icon name="collection"/><span><strong>{ownedCards.length === 0 ? 'Your collection has no cards to offer' : 'Every owned card is already reserved'}</strong><small>{ownedCards.length === 0 ? 'Add a card first, or create a wanted-card post that does not promise a specific return card.' : 'Close or complete an active trade before listing one of these cards again.'}</small></span></div> : <><label>{postKind === 'offering_card' ? 'Owned card printing' : 'Catalog card printing'}<select value={primaryId} onChange={(event) => setPrimaryId(event.target.value)} required>{primarySource.map((asset) => <option value={asset.id} key={asset.id}>{asset.name} · {asset.number} · {asset.variant} · {asset.language}</option>)}</select></label>{primary && <div className="community-trade-preview-v6"><CardArt asset={primary} size="sm"/><span><strong>{primary.name}</strong><small>{primary.number} · {primary.setCode}</small><em>{primary.variant} · {primary.language}{postKind === 'offering_card' ? ` · ${primaryAvailableQuantity} of ${primary.quantity} available` : ''}</em></span></div>}<div className="form-grid"><label>Quantity<input type="number" value={quantity} onChange={(event) => setQuantity(Number(event.target.value))} min="1" max={maximumQuantity} required/></label><label>{postKind === 'offering_card' ? 'Condition shown' : 'Desired condition'}<select value={condition} onChange={(event) => setCondition(event.target.value as CommunityTradeDraftV6['desiredCondition'])}><option value="near_mint">Near Mint</option><option value="excellent">Excellent</option><option value="good">Good</option><option value="light_played">Light Played</option><option value="played">Played</option></select></label><label className="read-only-field">Language<output>{primary?.language ?? '—'}</output></label></div></>}</section><fieldset className="community-trade-modes-v6"><legend>{postKind === 'offering_card' ? 'What do you want in return?' : 'How do you want to get it?'}</legend>{([
    ['money', postKind === 'offering_card' ? 'Ask for money' : 'Buy it', 'chart'],
    ['any_card', postKind === 'offering_card' ? 'Any card' : 'Trade with any card', 'cards'],
    ['specific_card', postKind === 'offering_card' ? 'A specific card' : 'Trade a specific card', 'trade'],
    ['open', 'Open to any action', 'sparkle'],
  ] as const).map(([value, label, icon]) => <label className={exchangeMode === value ? 'active' : ''} key={value}><input type="radio" name="exchange-mode" value={value} checked={exchangeMode === value} onChange={() => setExchangeMode(value)}/><span><Icon name={icon}/><strong>{label}</strong></span></label>)}</fieldset>{exchangeMode === 'money' && <section className="community-money-v6"><label>{postKind === 'offering_card' ? 'Asking price in EUR' : 'Maximum budget in EUR (optional)'}<span className="community-euro-input-v6"><b>€</b><input value={amount} onChange={(event) => setAmount(event.target.value)} inputMode="decimal" placeholder={postKind === 'offering_card' ? '0.00' : 'Optional'} required={postKind === 'offering_card'} aria-describedby="community-money-help-v6"/></span></label><p id="community-money-help-v6"><Icon name="info"/>{postKind === 'offering_card' ? '€0 means you are giving the card away for free.' : 'Leave the budget empty to say only that you are looking to buy.'} TCG Harbor does not process the payment.</p></section>}{exchangeMode === 'specific_card' && <section className="community-trade-form-section-v6"><p className="eyebrow">{postKind === 'offering_card' ? 'Specific card wanted in return' : 'Specific owned card offered in return'}</p>{postKind === 'seeking_card' && availableOwnedCards.length === 0 ? <div className="community-trade-empty-v6"><Icon name="collection"/><span><strong>No unreserved owned card is available</strong><small>Choose “Trade with any card” or another action, add a card, or close an active trade.</small></span></div> : <><label>Exact card printing<select value={specificId} onChange={(event) => setSpecificId(event.target.value)} required><option value="">Choose a card</option>{specificSource.filter((asset) => asset.id !== primaryId).map((asset) => <option value={asset.id} key={asset.id}>{asset.name} · {asset.number} · {asset.variant} · {asset.language}</option>)}</select></label>{specific && <div className="community-trade-preview-v6"><CardArt asset={specific} size="sm"/><span><strong>{specific.name}</strong><small>{specific.number} · {specific.setCode}</small><em>{specific.variant} · {specific.language}</em></span></div>}</>}</section>}<label className="community-trade-notes-v6">Community note <small>{notes.length}/1000</small><textarea value={notes} onChange={(event) => setNotes(event.target.value)} maxLength={1000} rows={3} placeholder="Condition details, meetup availability, or what you are flexible about…"/></label>{error && <p className="form-error" role="alert"><Icon name="info"/>{error}</p>}<footer><Button type="button" variant="ghost" onClick={onClose}>Cancel</Button><Button type="submit" disabled={runtime.mutating || !primaryId || (exchangeMode === 'specific_card' && !specificId)} icon="send">{runtime.mutating ? 'Publishing…' : 'Publish to community'}</Button></footer></form></Modal>;
}
