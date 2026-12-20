import { describe, it, expect } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';

const rootDir = process.cwd();
const rules = fs.readFileSync(path.join(rootDir, 'firestore.rules'), 'utf8');
const profileSync = fs.readFileSync(path.join(rootDir, 'src/lib/profileSync.ts'), 'utf8');
const loginFile = fs.readFileSync(path.join(rootDir, 'src/components/Login.tsx'), 'utf8');

function extractMatchBlock(source: string, header: string): string {
  const start = source.indexOf(header);
  expect(start, `Missing block: ${header}`).toBeGreaterThanOrEqual(0);
  const openBrace = source.indexOf('{', start + header.length);
  let depth = 0;
  for (let i = openBrace; i < source.length; i++) {
    if (source[i] === '{') depth++;
    if (source[i] === '}') {
      depth--;
      if (depth === 0) {
        return source.slice(start, i + 1);
      }
    }
  }
  throw new Error(`Unclosed block: ${header}`);
}

describe('Firestore Rules Entitlement Lockdown', () => {
  it('makes users/{userId}/subscriptions strictly read-only for clients (no create/update/delete)', () => {
    const subBlock = extractMatchBlock(rules, 'match /subscriptions/{subscriptionId}');
    expect(subBlock).toMatch(/allow\s+get:\s*if\s+isValidId\(userId\)\s*&&\s*isValidId\(subscriptionId\)\s*&&\s*\(isOwner\(userId\)\s*\|\|\s*isAdmin\(\)\);/);
    expect(subBlock).toMatch(/allow\s+list:\s*if\s+isOwner\(userId\)\s*\|\|\s*isAdmin\(\);/);
    expect(subBlock).toMatch(/allow\s+create,\s*update,\s*delete:\s*if\s+false;/);
    expect(rules).not.toContain('isValidSubscription');
  });

  it('guards protected entitlement, billing, trial, and role fields on users/{userId} create and update', () => {
    const protectedKeysBlock = extractMatchBlock(rules, 'function protectedUserEntitlementKeys()');
    const requiredProtectedFields = [
      'role',
      'isAdmin',
      'plan',
      'planId',
      'planLevel',
      'isPremium',
      'premium',
      'subscriptionStatus',
      'status',
      'billingCycle',
      'currentPeriodEnd',
      'accessUntil',
      'trial',
      'trialEnd',
      'trialEndsAt',
      'stripeCustomerId',
      'stripeSubscriptionId',
      'entitlement',
      'entitlementStatus',
      'entitlementSource',
    ];
    for (const field of requiredProtectedFields) {
      expect(protectedKeysBlock, `Missing protected field '${field}'`).toContain(`'${field}'`);
    }

    const usersBlock = extractMatchBlock(rules, 'match /users/{userId}');
    expect(usersBlock).toContain('hasNoPaidEntitlementOnCreate(request.resource.data)');
    expect(usersBlock).toContain('doesNotModifyProtectedUserFields()');
    expect(rules).toContain(
      'return !request.resource.data.diff(resource.data).affectedKeys().hasAny(protectedUserEntitlementKeys());'
    );

    const createGuard = extractMatchBlock(rules, 'function hasNoPaidEntitlementOnCreate(data)');
    expect(createGuard).toContain("data.role == 'user'");
    expect(createGuard).toContain('data.isAdmin == false');
    expect(createGuard).toContain("data.plan in ['Free', 'free', '']");
    expect(createGuard).toContain('data.isPremium == false');
    expect(createGuard).toContain('data.premium == false');
    expect(createGuard).toContain("data.subscriptionStatus in ['inactive', 'none', '']");
    expect(createGuard).toContain("!('currentPeriodEnd' in data)");
    expect(createGuard).toContain("!('accessUntil' in data)");
    expect(createGuard).toContain('data.trial == false');
    expect(createGuard).toContain("!('stripeSubscriptionId' in data)");
  });

  it('prevents wildcard subcollection rule from bypassing billing/entitlement subcollections', () => {
    const protectedSubCols = extractMatchBlock(rules, 'function isProtectedUserSubcollection(subCol)');
    for (const sub of [
      'subscriptions',
      'entitlements',
      'billing',
      'payments',
      'invoices',
      'webhooks',
      'kiwifyWebhookEvents',
    ]) {
      expect(protectedSubCols).toContain(`'${sub}'`);
    }

    const wildcardBlock = extractMatchBlock(rules, 'match /{subCol}/{docId}');
    const nestedBlock = extractMatchBlock(wildcardBlock, 'match /{nestedPath=**}');
    expect(wildcardBlock).toContain('!isProtectedUserSubcollection(subCol)');
    expect(nestedBlock).toContain('!isProtectedUserSubcollection(subCol)');
  });

  it('keeps top-level entitlements write-locked and kiwifyWebhookEvents server-only', () => {
    const entBlock = extractMatchBlock(rules, 'match /entitlements/{emailDocId}');
    expect(entBlock).toMatch(/allow\s+create,\s*update,\s*delete:\s*if\s+false;/);
    expect(entBlock).toContain('request.auth.token.email_verified == true');
    expect(entBlock).toContain('emailDocId == request.auth.token.email.lower()');

    const eventsBlock = extractMatchBlock(rules, 'match /kiwifyWebhookEvents/{eventKey}');
    expect(eventsBlock).toMatch(/allow\s+read,\s*write:\s*if\s+false;/);

    const catchAll = extractMatchBlock(rules, 'match /{document=**}');
    expect(catchAll).toMatch(/allow\s+read,\s*write:\s*if\s+false;/);
  });

  it('does not write server-controlled entitlement fields inside client syncToFirestore updates', () => {
    const syncStart = profileSync.indexOf('const syncToFirestore = useCallback');
    expect(syncStart).toBeGreaterThanOrEqual(0);
    const payloadStart = profileSync.indexOf('const payload: Record<string, any> = {', syncStart);
    const payloadEnd = profileSync.indexOf('await setDoc(userDocRef, stripUndefinedDeep(payload)', payloadStart);
    expect(payloadStart).toBeGreaterThanOrEqual(0);
    expect(payloadEnd).toBeGreaterThan(payloadStart);

    const payloadSection = profileSync.slice(payloadStart, payloadEnd);
    expect(payloadSection).not.toMatch(/\bplan\s*:/);
    expect(payloadSection).not.toMatch(/\bisPremium\s*:/);
    expect(payloadSection).not.toMatch(/\bsubscriptionStatus\s*:/);
    expect(payloadSection).not.toMatch(/\bplanLevel\s*:/);
    expect(payloadSection).not.toMatch(/\baccessUntil\s*:/);
    expect(payloadSection).not.toMatch(/\bstripeSubscriptionId\s*:/);
  });

  it('creates initial accounts strictly as Free / inactive without paid entitlements', () => {
    expect(profileSync).toContain("plan: 'Free',\n              isPremium: false,\n              subscriptionStatus: 'inactive',");
    const loginFreeMatches = loginFile.match(/plan:\s*'Free'[\s\S]{0,80}isPremium:\s*false[\s\S]{0,80}subscriptionStatus:\s*'inactive'/g);
    expect(loginFreeMatches?.length).toBeGreaterThanOrEqual(1);
  });
});
