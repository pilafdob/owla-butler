import {PROVIDER_NAMES,type ProviderId} from './provider';
import {codexModelBuckets,LimitBucket,UsageSnapshot} from './usage';

export interface ProviderExhaustion {
  provider: ProviderId;
  exhausted: boolean;
  /** Unix seconds when the provider reports that it becomes usable again. */
  resetsAt: number | null;
  /** The provider gave no reset time: `resetsAt` is only when OWLA tries it again. */
  estimated?: true;
  reason: string;
  /** Which models the limit covers. OpenCode's free tier shares one limit, so
   *  a free-tier limit leaves paid models (such as OpenCode Go's) usable. */
  scope: 'provider' | 'free models';
}

const OK = (provider: ProviderId): ProviderExhaustion => ({ provider, exhausted: false, resetsAt: null, reason: '', scope: 'provider' });

/** How long a limit error without a readable window keeps Codex or Claude Code out of selection. */
export const LIMIT_RETRY_SECONDS = 15 * 60;
/** The limit-error wordings every Codex reader agrees on (providers audit P9). */
export const LIMIT_ERROR = /rate.?limit|usage limit|limit reached|\b429\b|quota|too many requests/i;
/** Whether any window is full, and when the last full one resets. A window whose reset has passed does not count. */
function fullWindows(buckets: LimitBucket[], now: number): { exhausted: boolean; resetsAt: number | null } {
  let resetsAt: number | null = null;
  let exhausted = false;
  for (const bucket of buckets) for (const window of [bucket.primary, bucket.secondary]) {
    if (!window || typeof window.usedPercent !== 'number' || !Number.isFinite(window.usedPercent) || window.usedPercent < 100) continue;
    const reset = typeof window.resetsAt === 'number' && Number.isFinite(window.resetsAt) ? window.resetsAt : null;
    if (reset !== null && reset <= now) continue;
    exhausted = true;
    if (reset !== null && (resetsAt === null || reset > resetsAt)) resetsAt = reset;
  }
  return { exhausted, resetsAt };
}
/**
 * Codex reports a percentage per usage window. A window that reached 100 per
 * cent is exhausted until it resets; a window whose reset time has passed no
 * longer blocks, and with several full windows the latest reset decides. A
 * limit error without a readable window holds Codex back for a bounded retry,
 * as Claude Code's does. A bucket that covers one model (codexModelExhaustion)
 * leaves the others usable.
 */
export function codexExhaustion(usage: UsageSnapshot | null, error?: string, now = Date.now() / 1000): ProviderExhaustion {
  const own = codexModelBuckets(usage), latest = usage?.rateLimits;
  const { exhausted, resetsAt } = fullWindows([
    ...(latest && !own.has(latest.limitId ?? '') ? [latest] : []),
    ...Object.entries(usage?.rateLimitsByLimitId ?? {}).filter(([id]) => !own.has(id)).map(([, bucket]) => bucket),
  ], now);
  if (!exhausted && error && LIMIT_ERROR.test(error))
    return { provider: 'codex', exhausted: true, resetsAt: now + LIMIT_RETRY_SECONDS, estimated: true, reason: 'Codex usage limit reached.', scope: 'provider' };
  return exhausted
    ? { provider: 'codex', exhausted: true, resetsAt, reason: 'Codex usage limit reached.', scope: 'provider' }
    : OK('codex');
}

/** The limit of this one Codex model, apart from the limit every Codex model shares. */
export function codexModelExhaustion(usage: UsageSnapshot | null, model: string, now = Date.now() / 1000): ProviderExhaustion {
  const name = model.toLowerCase().replace(/[^a-z0-9]/g, '');
  const own = [...codexModelBuckets(usage)].filter(([, owner]) => owner === name).flatMap(([id]) => usage?.rateLimitsByLimitId?.[id] ?? []);
  const { exhausted, resetsAt } = fullWindows(own, now);
  return exhausted ? { provider: 'codex', exhausted: true, resetsAt, reason: 'The Codex limit for ' + model + ' is reached.', scope: 'provider' } : OK('codex');
}

/** Whether this model's own limit is reached while the provider still serves other models. */
export function modelLimitFull(provider: ProviderId, usage: UsageSnapshot | null, model: string): boolean {
  return provider === 'claude' ? claudeModelFull(usage, model) : provider === 'codex' && codexModelExhaustion(usage, model).exhausted;
}

/**
 * OpenCode reports exhaustion as a provider error that carries the moment the
 * limit resets.
 */
export function opencodeExhaustion(error: unknown, resetsAt: number | null): ProviderExhaustion {
  const text = error instanceof Error ? error.message : String(error);
  const free = /free-limit|free usage limit/i.test(text);
  if (!free && !LIMIT_ERROR.test(text)) return OK('opencode');
  return {
    provider: 'opencode',
    exhausted: true,
    resetsAt,
    reason: free ? 'The OpenCode free models’ shared limit is reached.' : 'OpenCode usage limit reached.',
    scope: free ? 'free models' : 'provider',
  };
}

/**
 * Claude Code reports each plan window with a reset time. A full or rejected
 * window is exhausted until that time passes. Only the two windows every model
 * shares count: a full weekly Opus window leaves Sonnet usable (claudeModelFull).
 * A usage-limit error without a readable window is a bounded retry, as with Codex.
 */
export function claudeExhaustion(usage: UsageSnapshot | null, error?: string, now = Date.now() / 1000): ProviderExhaustion {
  const shared = usage?.rateLimitsByLimitId?.claude;
  const { exhausted, resetsAt } = fullWindows(shared ? [shared] : [], now);
  if (!exhausted && error && LIMIT_ERROR.test(error))
    return { provider: 'claude', exhausted: true, resetsAt: now + LIMIT_RETRY_SECONDS, estimated: true, reason: 'Claude usage limit reached.', scope: 'provider' };
  return exhausted
    ? { provider: 'claude', exhausted: true, resetsAt, reason: 'Claude usage limit reached.', scope: 'provider' }
    : OK('claude');
}

/** Whether the weekly window of this model's family (Opus or Sonnet) is full. */
export function claudeModelFull(usage: UsageSnapshot | null, model: string, now = Date.now() / 1000): boolean {
  const family = /opus|sonnet/i.exec(model)?.[0].toLowerCase();
  const window = family ? usage?.rateLimitsByLimitId?.['claude-seven_day_' + family]?.primary : null;
  return !!window && window.usedPercent >= 100 && !(typeof window.resetsAt === 'number' && window.resetsAt <= now);
}

export function exhaustionLabel(state: ProviderExhaustion): string {
  if (!state.exhausted) return '';
  const reset = state.resetsAt ? (state.estimated ? ' OWLA tries it again after ' : ' It resets ') + new Date(state.resetsAt * 1000).toLocaleString() + '.' : '';
  return state.reason + reset;
}

/** A short description of every connected provider, for the in-chat notice. */
export function describeProviders(states: ProviderExhaustion[]): string {
  return states
    .map(state => {
      const name = PROVIDER_NAMES[state.provider];
      const reset = state.resetsAt ? (state.estimated ? ' OWLA tries it again after ' : ' Resets ') + new Date(state.resetsAt * 1000).toLocaleString() + '.' : '';
      return name + ' — usage exhausted.' + reset;
    })
    .join('\n');
}
