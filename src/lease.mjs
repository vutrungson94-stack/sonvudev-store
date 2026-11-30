// A shared lease for work that must run once across origins.
//
// Three origins each run the order sweeper. A local mutex only protects one
// process, so the same unpaid order can be read, warned and cancelled three
// times. This module owns the lease protocol; it does not change what the
// sweeper does, only whether this process gets to do it.
//
// Free tier uses a table in the Supabase project the shop already has. Paid
// tier declares a Redis adapter in config/capacity.json but nothing contacts a
// paid service until an operator opts in. If the lock source is unavailable,
// `withLease` fails closed: no origin sweeps rather than two sweeping at once.
import { env, isConfigured } from './config.js';
import { supabaseAuthHeaders } from './supabase-http.js';

const DEFAULT_NAME = 'order-sweeper';
const DEFAULT_TTL_SECONDS = 120;

export const leaseConfig = {
  enabled: /^(1|true|yes|on)$/i.test(process.env.ORDER_SWEEPER_LOCK_ENABLED || ''),
  name: process.env.ORDER_SWEEPER_LOCK_NAME || DEFAULT_NAME,
  ttlSeconds: Math.max(30, Number(process.env.ORDER_SWEEPER_LOCK_TTL_SECONDS) || DEFAULT_TTL_SECONDS),
};

async function acquireSupabaseLease(name, ttlSeconds) {
  if (!isConfigured.supabase) return false;
  const response = await fetch(`${env.supabase.url}/rest/v1/rpc/acquire_sweeper_lock`, {
    method: 'POST',
    headers: supabaseAuthHeaders({ 'Content-Type': 'application/json' }),
    body: JSON.stringify({ p_name: name, p_ttl_seconds: ttlSeconds }),
    signal: AbortSignal.timeout(10000),
  });
  if (!response.ok) {
    const detail = await response.text().catch(() => '');
    throw new Error(`lease acquire failed: Supabase ${response.status}: ${String(detail).slice(0, 200)}`);
  }
  const body = await response.json().catch(() => null);
  return body === true;
}

/**
 * Run `work` only when this process holds the shared lease.
 *
 * Returns { ran:false, reason } when the lease is disabled or not acquired, and
 * { ran:true, result } when it ran. A thrown acquire error propagates to the
 * caller, which logs it and skips the sweep — never a duplicate sweep.
 *
 * @param {string} name lease name
 * @param {() => Promise<unknown>} work
 * @param {{enabled?: boolean, acquire?: (name: string, ttl: number) => Promise<boolean>, ttlSeconds?: number}} [options]
 */
export async function withLease(name, work, options = {}) {
  const enabled = options.enabled ?? leaseConfig.enabled;
  if (!enabled) return { ran: false, reason: 'disabled' };
  const acquire = options.acquire || acquireSupabaseLease;
  const acquired = await acquire(name, options.ttlSeconds ?? leaseConfig.ttlSeconds);
  if (!acquired) return { ran: false, reason: 'held-by-another-origin' };
  return { ran: true, result: await work() };
}
