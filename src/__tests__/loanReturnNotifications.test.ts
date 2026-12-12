import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

describe('loan return notifications and Lent highlight UX', () => {
  it('updates confirm_card_return_v1 to notify the lender with a link to Lent', () => {
    const migration = readFileSync(
      new URL('../../supabase/migrations/20261211121800_loan_return_notifications.sql', import.meta.url),
      'utf8',
    );

    expect(migration).toMatch(/create\s+or\s+replace\s+function\s+public\.confirm_card_return_v1/i);
    expect(migration).toContain('insert into public.notifications');
    expect(migration).toContain("'trade_status_changed'");
    expect(migration).toContain("'/collection?tab=lent'");
    expect(migration).toContain("'borrower_marked_returned'");
    expect(migration).toMatch(/grant\s+execute\s+on\s+function\s+public\.confirm_card_return_v1\(uuid\)\s+to\s+authenticated/i);
  });

  it('highlights borrower-returned cards in Lent, removes Awaiting return text, and enlarges quantity', () => {
    const appSource = readFileSync(new URL('../App.tsx', import.meta.url), 'utf8');
    const cssSource = readFileSync(new URL('../styles.css', import.meta.url), 'utf8');

    expect(appSource).not.toContain('Awaiting return');
    expect(appSource).toContain('loan-return-pending');
    expect(appSource).toContain('Return pending confirmation');
    expect(appSource).toContain('asset-qty');
    expect(appSource).toContain('requestedTab');
    expect(cssSource).toContain('.asset-card.loan-return-pending');
    expect(cssSource).toContain('.asset-card footer .asset-qty strong');
  });

  it('supports return denial with note and lender immediate return across migration and modal UI', () => {
    const migration = readFileSync(
      new URL('../../supabase/migrations/20261211133000_loan_return_confirm_deny_and_lender_override.sql', import.meta.url),
      'utf8',
    );
    const modalSource = readFileSync(new URL('../components/AssetDetailModal.tsx', import.meta.url), 'utf8');

    expect(migration).toMatch(/create\s+or\s+replace\s+function\s+public\.confirm_card_return_v1\(\s*p_loan_id\s+uuid,\s*p_note\s+text/i);
    expect(migration).toMatch(/create\s+or\s+replace\s+function\s+public\.deny_card_return_v1\(\s*p_loan_id\s+uuid,\s*p_note\s+text/i);
    expect(migration).toContain('v_loan.borrower_id');
    expect(migration).toContain('v_loan.lender_id');
    expect(migration).toContain("'lender_denied_return'");
    expect(migration).toContain("'lender_confirmed_return'");
    expect(migration).toMatch(/grant\s+execute\s+on\s+function\s+public\.deny_card_return_v1\(uuid,\s*text\)\s+to\s+authenticated/i);

    expect(modalSource).toContain('Deny return');
    expect(modalSource).toContain('Confirm return');
    expect(modalSource).toContain('Mark as returned');
    expect(modalSource).toContain('Return note (optional)');
    expect(modalSource).toContain('Previous return request was denied');
  });
});
