import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

describe('trade post rate limit migration', () => {
  it('increases the hourly guard_trade_post limit from 6 to 20 while preserving auth checks', () => {
    const migration = readFileSync(
      new URL('../../supabase/migrations/20261210124500_increase_trade_post_rate_limit.sql', import.meta.url),
      'utf8',
    );

    expect(migration).toMatch(/create\s+or\s+replace\s+function\s+public\.guard_trade_post\(\)/i);
    expect(migration).toContain("interval '1 hour') >= 20");
    expect(migration).not.toContain("interval '1 hour') >= 6");
    expect(migration).toContain('private.is_active_community_member(new.community_id, new.author_id)');
    expect(migration).toMatch(/revoke\s+execute\s+on\s+function\s+public\.guard_trade_post\(\)\s+from\s+public,\s*anon,\s*authenticated/i);
  });
});
