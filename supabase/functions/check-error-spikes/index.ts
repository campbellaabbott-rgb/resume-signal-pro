// deploy-stamp: 2026-10-08T12:00Z
//
// IT NEVER RAN (register L10-20). Nothing called it: no cron, no page, no
// script, and a header-less cron could not have passed its admin-key check
// anyway, while 20261004110000 says browser errors "are mailed to the owner by
// check-error-spikes". Since 2026-10-08 it answers the owner's ADMIN_API_KEY
// (constant time) or the alerts cron key (x-alerts-cron, the vault key
// check-alerts uses, checked by alerts_cron_key_matches), and 20261008128000
// runs it every 15 minutes, the window detect_user_error_spikes looks at.
// It mails the owner only for an incident, from our alerts sender; it used to
// mail on any error in the window, which on a schedule would be a mail for
// every browser hiccup. The send's answer is read and said in the response.
//
// TWO KINDS OF INCIDENT (bug sweep of 2026-11-18, OPS-M1 and OPS-2).
//   - A VISITOR SPIKE: one visitor whose errors jumped past their own
//     baseline (detect_user_error_spikes(5, 15, 24)), as before.
//   - AN ERROR WAVE: many rows of one error, whoever wrote them. The rows the
//     browser writes with no visitor id -- every crash (CRASH_*), every
//     edge-function failure the error parser reports, a circuit breaker
//     opening, the checkout's and the paid pages' failures -- could never
//     spike, since the spike reads only rows that name a visitor. The window's
//     rows are now read with the service role and grouped by error type and
//     code (a paid function's rows on their own). A group is a wave when it
//     holds WAVE_FLOOR rows (CRITICAL_FLOOR for a crash, a breaker opening or
//     a paid function's row) and more than WAVE_MULTIPLIER times its own
//     average for a 15-minute window over the 24 hours before it.
// The cron's gate (20261121170000) posts when either kind could be there.
//
// ONE DOOR PER ERROR CODE (OPS-2). The six-hour cooldown had one door, 'all':
// one noisy visitor's spike kept every other incident out of the owner's
// inbox for six hours. Each incident now knocks at a door of its own error
// code, and the two kinds never share one: a wave knocks in the wave doors, a
// visitor spike in the spike doors (one for each code its rows carry), a paid
// function's rows apart in both (doorFor). So one visitor's spike is mailed
// once in six hours, a wave of that same error is still mailed when it
// starts, and a different error is mailed when it starts. Nothing caps the
// mails across codes (none was approved): a run sends at most one mail, and
// the schedule runs it every 15 minutes. A mail nobody accepted gives back
// every door it took.
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2';
import { defang } from './defang.ts';
import { adminKeyAccepted, adminKeyRefusal } from '../_shared/admin-key.ts';

// Provable from outside without the key: every response, the preflight
// included, carries this in x-fn-build.
// 2026-11-12.1 (bug round of 2026-11-08, part A, ops-alerts lane): the spike mail is sent from our own domain first and Resend's onboarding sender second, and one nobody accepted gives its six-hour door back.
// 2026-11-21.1 (bug round of 2026-11-19, ops-alarm lane, OPS-M1 and OPS-2): an error wave with no visitor id mails the owner, and each error code has its own six-hour door, a wave's apart from a visitor spike's.
// 2026-12-19.1: re-stamp only, so a deploy of what changed in this file since 2026-11-21.1 can be told from the live build.
// 2026-12-27.2 (fix/1227-admin-lockout): 5 wrong admin tries from one address refuse it for 15 minutes, the right password included (429); ADMIN_API_KEY is exempt (_shared/admin-key.ts adminKeyRefusal).
const FN_BUILD = 'check-error-spikes.2026-12-27.2';

/** At most one mail per door per this many minutes, however often it runs. */
const MAIL_COOLDOWN_MINUTES = 360;
/** The cooldown's doors: one bucket per error code and kind, given back when no sender accepted the mail. */
const MAIL_DOOR = 'check-error-spikes:owner';
/** mail_door_take refuses a bucket longer than this (20261004100000), so no door name is. */
const BUCKET_MAX = 64;
/** A visitor spike whose rows the window read did not reach knocks here, in the spike doors. */
const UNREAD_SPIKE_BUCKET = 'visitor-spike';
/**
 * WHO THE MAIL COMES FROM (NB-36). It went from alerts@resend.dev only, which
 * the account may not be allowed to send from. Our own domain first, then
 * Resend's onboarding sender, which reaches the account's own address.
 */
const SPIKE_SENDERS = ['Resume Booster Alerts <alerts@resumebooster.work>', 'Resume Booster Alerts <onboarding@resend.dev>'];

/** The window the cron runs once per, and the one every reading here looks at. */
const WINDOW_MINUTES = 15;
/** The wave's baseline: this many hours before the window, as an average per window. */
const BASELINE_HOURS = 24;
const WINDOWS_PER_BASELINE = (BASELINE_HOURS * 60) / WINDOW_MINUTES;
/** Rows of one error in the window before it can be a wave. */
const WAVE_FLOOR = 10;
/** ...and for a crash, a circuit breaker opening, or a row from a function someone paid for. */
const CRITICAL_FLOOR = 3;
/** A wave is also more than this many times its own 24-hour average for a window. */
const WAVE_MULTIPLIER = 3;
/** The window's newest rows read (PostgREST's own cap); a count past it is "at least". */
const WINDOW_READ_LIMIT = 1000;
/** At most this many groups at their floor are judged against their baseline (two counts each). */
const MAX_WAVES_JUDGED = 8;
/** At most this many doors are knocked at in one run. */
const MAX_DOORS = 12;
/** The row this function writes about its own findings: never an error of the site. */
const OWN_ROW_TYPE = 'spike_detection';
const WINDOW_COLUMNS = 'id, created_at, error_type, error_code, error_message, http_status, function_name, visitor_id';

/**
 * The functions that take a payment or deliver what was paid for, as the
 * browser names them in an error row's function_name. The cron's gate in
 * 20261121170000 lists the same names.
 */
const PAID_FUNCTIONS: ReadonlySet<string> = new Set([
  'analyze-resume',
  'create-agent-checkout',
  'create-checkout',
  'create-pass-checkout',
  'create-product-checkout',
  'create-scan-pack-checkout',
  'create-subscription-checkout',
  'generate-apply-package',
  'generate-ats-defense',
  'generate-career-path',
  'generate-career-snapshot',
  'generate-graduate-gameplan',
  'generate-interview-coach',
  'generate-keyword-fix',
  'generate-premium-package',
  'generate-premium-package-stream',
  'import-freelance-profile',
  'recover-purchase',
  'verify-product-purchase',
  'verify-scan-pack-purchase',
]);

const corsHeaders: Record<string, string> = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type, x-admin-key, x-alerts-cron',
  'Access-Control-Expose-Headers': 'x-fn-build',
  'x-fn-build': FN_BUILD,
};

interface ErrorSpike {
  visitor_id: string;
  recent_error_count: number;
  baseline_hourly_rate: number;
  spike_multiplier: number;
  recent_error_types: string[];
  last_error_at: string;
  is_spike: boolean;
}

interface ErrorDiagnostic {
  error_type: string;
  error_code: string;
  error_count: number;
  unique_users: number;
  avg_per_user: number;
  most_recent: string;
  sample_message: string;
  affected_functions: string[];
}

type ErrorRow = Record<string, unknown>;

/** One error type and code (a paid function's rows on their own) that reached its floor. */
interface ErrorWave {
  error_type: string;
  error_code: string;
  paid: boolean;
  critical: boolean;
  count: number;
  /** True when the window read was cut at its cap, so the count is a lower bound. */
  at_least: boolean;
  floor: number;
  /** The 24-hour average per 15-minute window, or null when it could not be read. */
  baseline_per_window: number | null;
  is_wave: boolean;
  visitors: number;
  functions: string[];
  sample_message: string;
  door: string;
}

const text = (v: unknown): string => (v === null || v === undefined ? '' : String(v));
const isPaid = (row: ErrorRow): boolean => PAID_FUNCTIONS.has(text(row.function_name));
const isCritical = (code: string, paid: boolean): boolean =>
  paid || code.startsWith('CRASH_') || code === 'CIRCUIT_BREAKER_OPEN';

/** Which incident knocks: an error wave (any visitor) or one visitor's spike. */
type IncidentKind = 'wave' | 'spike';
const DOOR_PREFIX: Record<IncidentKind, { free: string; paid: string }> = {
  wave: { free: 'code:', paid: 'paid:' },
  spike: { free: 'visitor:', paid: 'visitor-paid:' },
};

/**
 * The door an error code knocks at, in its incident kind's own door space:
 * a spike never takes the door a wave of the same error needs, nor the
 * reverse. Our own codes are upper-case words and name their bucket when it
 * fits mail_door_take's length; any other text a browser wrote, or a name too
 * long, is hashed, so the counter table never holds a stranger's words (its
 * comment: "never an address") and the knock is never refused for its length.
 */
async function doorFor(kind: IncidentKind, code: string, paid: boolean): Promise<string> {
  const prefix = paid ? DOOR_PREFIX[kind].paid : DOOR_PREFIX[kind].free;
  if (/^[A-Z0-9_]+$/.test(code) && prefix.length + code.length <= BUCKET_MAX) return prefix + code;
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(code));
  const hex = Array.from(new Uint8Array(digest), (b) => b.toString(16).padStart(2, '0')).join('');
  return `${prefix}#${hex.slice(0, 16)}`;
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') {
    return new Response(null, { headers: corsHeaders });
  }

  try {
    const unauthorized = () => new Response(
      JSON.stringify({ error: 'Unauthorized' }),
      { status: 401, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
    );
    // The owner's key, or the alerts cron's. Anything else is refused before
    // a client exists.
    const refused = await adminKeyRefusal(req.headers, req.headers.get('x-admin-key') ?? '');
    if (refused) return new Response(JSON.stringify({ error: refused.error }), { status: refused.status, headers: { ...corsHeaders, 'Content-Type': 'application/json' } });
    const byOwner = adminKeyAccepted(req.headers.get('x-admin-key') ?? '');
    const cronKey = req.headers.get('x-alerts-cron') ?? '';
    if (!byOwner && cronKey.length < 32) {
      console.log('[ErrorCheck] Unauthorized access attempt');
      return unauthorized();
    }

    const supabaseUrl = Deno.env.get('SUPABASE_URL')!;
    const supabaseServiceKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!;
    const adminEmail = Deno.env.get('ADMIN_EMAIL');
    const resendApiKey = Deno.env.get('RESEND_API_KEY');

    const supabase = createClient(supabaseUrl, supabaseServiceKey);
    if (!byOwner) {
      const { data: matches, error: keyError } = await supabase.rpc('alerts_cron_key_matches', { p_key: cronKey });
      if (keyError || matches !== true) {
        if (keyError) console.error('[ErrorCheck] cron key check failed:', keyError.message?.slice(0, 160));
        return unauthorized();
      }
    }

    const now = Date.now();
    const windowStart = new Date(now - WINDOW_MINUTES * 60 * 1000).toISOString();
    const baselineStart = new Date(now - WINDOW_MINUTES * 60 * 1000 - BASELINE_HOURS * 3600 * 1000).toISOString();

    // Detect user error spikes
    const { data: spikes, error: spikeError } = await supabase.rpc('detect_user_error_spikes', {
      p_spike_threshold: 5,
      p_recent_minutes: WINDOW_MINUTES,
      p_baseline_hours: BASELINE_HOURS
    });

    if (spikeError) {
      console.error('Failed to detect spikes:', spikeError);
      throw spikeError;
    }

    // The window's rows, every visitor's and none: the waves are counted here.
    const { data: recentErrors, error: recentError } = await supabase
      .from('error_telemetry')
      .select(WINDOW_COLUMNS)
      .gte('created_at', windowStart)
      .order('created_at', { ascending: false })
      .limit(WINDOW_READ_LIMIT);

    if (recentError) {
      console.error('Failed to get recent errors:', recentError);
    }

    const activeSpikes = (spikes as ErrorSpike[] || []).filter(s => s.is_spike);
    const allRecentErrors = (recentErrors as ErrorRow[] | null) || [];
    const siteErrors = allRecentErrors.filter((e) => text(e.error_type) !== OWN_ROW_TYPE);
    const readCut = allRecentErrors.length >= WINDOW_READ_LIMIT;

    // Group the window by error type and code, a paid function's rows apart.
    const groups = new Map<string, { type: string; code: string; paid: boolean; rows: ErrorRow[] }>();
    for (const e of siteErrors) {
      const type = text(e.error_type);
      const code = text(e.error_code);
      const paid = isPaid(e);
      const key = `${type}\u0000${code}\u0000${paid ? 1 : 0}`;
      const g = groups.get(key) ?? { type, code, paid, rows: [] };
      g.rows.push(e);
      groups.set(key, g);
    }
    const atFloor = [...groups.values()]
      .map((g) => ({ ...g, critical: isCritical(g.code, g.paid) }))
      .filter((g) => g.rows.length >= (g.critical ? CRITICAL_FLOOR : WAVE_FLOOR))
      .sort((a, b) => Number(b.critical) - Number(a.critical) || b.rows.length - a.rows.length)
      .slice(0, MAX_WAVES_JUDGED);

    // Each group at its floor against its own 24-hour average for a window:
    // two exact counts (the type and code; the same from paid functions), so
    // a steady trickle of one error is not an incident however long it runs.
    const countBefore = async (type: string, code: string, paidOnly: boolean): Promise<number | null> => {
      try {
        let q = supabase
          .from('error_telemetry')
          .select('id', { count: 'exact', head: true })
          .eq('error_type', type)
          .eq('error_code', code)
          .gte('created_at', baselineStart)
          .lt('created_at', windowStart);
        if (paidOnly) q = q.in('function_name', [...PAID_FUNCTIONS]);
        const { count, error } = await q;
        if (error || typeof count !== 'number') {
          if (error) console.error('[ErrorCheck] baseline count failed:', String(error.message ?? '').slice(0, 160));
          return null;
        }
        return count;
      } catch (countError) {
        console.error('[ErrorCheck] baseline count threw:', countError);
        return null;
      }
    };
    const waves: ErrorWave[] = [];
    for (const g of atFloor) {
      const paidBefore = await countBefore(g.type, g.code, true);
      const allBefore = g.paid ? paidBefore : await countBefore(g.type, g.code, false);
      const before = allBefore === null || paidBefore === null ? null : g.paid ? paidBefore : Math.max(0, allBefore - paidBefore);
      const baseline = before === null ? null : before / WINDOWS_PER_BASELINE;
      waves.push({
        error_type: g.type,
        error_code: g.code,
        paid: g.paid,
        critical: g.critical,
        count: g.rows.length,
        at_least: readCut,
        floor: g.critical ? CRITICAL_FLOOR : WAVE_FLOOR,
        baseline_per_window: baseline === null ? null : Math.round(baseline * 100) / 100,
        // A baseline that could not be read cannot clear a group at its floor.
        is_wave: baseline === null || g.rows.length > WAVE_MULTIPLIER * baseline,
        visitors: new Set(g.rows.map((r) => text(r.visitor_id)).filter(Boolean)).size,
        functions: [...new Set(g.rows.map((r) => text(r.function_name)).filter(Boolean))].slice(0, 5),
        sample_message: text(g.rows[0]?.error_message),
        door: await doorFor('wave', g.code, g.paid),
      });
    }
    const activeWaves = waves.filter((w) => w.is_wave);

    // Each incident and the doors it knocks at: a wave at its code's wave
    // door, a visitor spike at the spike doors of the codes its rows in the
    // window carry. A spike mailed earlier never holds back a wave.
    const spikeDoors: string[][] = [];
    for (const s of activeSpikes) {
      const doors = new Set<string>();
      for (const e of siteErrors) {
        if (text(e.visitor_id) !== text(s.visitor_id)) continue;
        doors.add(await doorFor('spike', text(e.error_code), isPaid(e)));
      }
      spikeDoors.push(doors.size > 0 ? [...doors] : [UNREAD_SPIKE_BUCKET]);
    }
    const doorsToKnock = [...new Set([...activeWaves.map((w) => w.door), ...spikeDoors.flat()])].slice(0, MAX_DOORS);

    // Log findings
    console.log(`[ErrorCheck] ${allRecentErrors.length} errors in last 15 min`);
    console.log(`[ErrorCheck] ${activeSpikes.length} user spikes, ${activeWaves.length} error waves detected`);

    const giveBack = async (buckets: string[]) => {
      for (const bucket of buckets) {
        try {
          const { error: giveError } = await supabase.rpc('mail_door_give', {
            p_door: MAIL_DOOR, p_bucket: bucket, p_window_minutes: MAIL_COOLDOWN_MINUTES,
          });
          if (giveError) console.error('Could not give a cooldown door back:', String(giveError.message ?? '').slice(0, 160));
        } catch (doorError) {
          console.error('Could not give a cooldown door back:', doorError);
        }
      }
    };

    // An INCIDENT is the alert. Errors alone are in the response and on
    // /errors. One mail per door per cooldown, so an incident that lasts an
    // hour is one message, and a different one is not held behind it.
    let mailed = false;
    const opened: string[] = [];
    let mailSkipped: string | null = activeSpikes.length === 0 && activeWaves.length === 0 ? 'no spike' : null;
    if (!mailSkipped && (!adminEmail || !resendApiKey)) mailSkipped = 'ADMIN_EMAIL or RESEND_API_KEY not set';
    if (!mailSkipped) {
      let doorUnread = false;
      for (const bucket of doorsToKnock) {
        const { data: due, error: doorErr } = await supabase.rpc('mail_door_take', {
          p_door: MAIL_DOOR, p_bucket: bucket, p_max: 1, p_window_minutes: MAIL_COOLDOWN_MINUTES,
        });
        if (doorErr) doorUnread = true;
        else if (due === true) opened.push(bucket);
      }
      if (opened.length === 0) {
        mailSkipped = doorUnread ? 'cooldown count unavailable' : 'cooldown: a spike mail went out in the last 6 hours';
      }
    }

    // The one-hour summary is read for a mail, or for the owner asking.
    let recentDiagnostics: ErrorDiagnostic[] = [];
    if (!mailSkipped || byOwner) {
      const { data: diagnostics, error: diagError } = await supabase.rpc('get_error_diagnostics', {
        p_hours_back: 1
      });
      if (diagError) console.error('Failed to get diagnostics:', diagError);
      recentDiagnostics = (diagnostics as ErrorDiagnostic[]) || [];
    }

    if (!mailSkipped) {
      const isNew = (doors: string[]) => doors.some((d) => opened.includes(d));
      const newCount = activeWaves.filter((w) => isNew([w.door])).length + spikeDoors.filter(isNew).length;
      // Every string below that came from error_telemetry was written by a
      // browser -- by anyone holding the publishable key -- so each passes
      // through defang() before it reaches the owner's inbox: no clickable
      // link, no mailto, capped. Counts and multipliers are ours and are not.
      const errorSummary = allRecentErrors.slice(0, 10).map((e: ErrorRow) =>
        `- [${defang(e.error_type, 64)}] ${defang(e.error_code, 64)}: ${e.error_message ? defang(e.error_message) : 'No message'}\n  Function: ${e.function_name ? defang(e.function_name, 128) : 'N/A'} | Visitor: ${e.visitor_id ? defang(String(e.visitor_id).substring(0, 12), 12) : 'unknown'}...`
      ).join('\n');

      const waveDetails = activeWaves.length > 0
        ? activeWaves.map(w =>
            `- ${isNew([w.door]) ? 'NEW' : 'ongoing, mailed in the last 6 hours'}: [${defang(w.error_type, 64)}] ${defang(w.error_code, 64)}${w.paid ? ' from a paid function' : ''}: ${w.at_least ? 'at least ' : ''}${w.count} rows in 15 min (floor ${w.floor}; ${w.baseline_per_window === null ? '24-hour average unread' : `24-hour average ${w.baseline_per_window} per 15 min`})\n  Visitors named: ${w.visitors} | Functions: ${w.functions.length ? w.functions.map((f) => defang(f, 128)).join(', ') : 'none named'}\n  Sample: ${w.sample_message ? defang(w.sample_message) : 'No message'}`
          ).join('\n')
        : 'No error waves';

      const spikeDetails = activeSpikes.length > 0
        ? activeSpikes.map((s, i) =>
            `- ${isNew(spikeDoors[i]) ? 'NEW' : 'ongoing, mailed in the last 6 hours'}: Visitor ${defang(String(s.visitor_id ?? '').substring(0, 12), 12)}...: ${s.recent_error_count} errors (${Number(s.spike_multiplier).toFixed(1)}x baseline)\n  Types: ${(s.recent_error_types ?? []).map((t) => defang(t, 64)).join(', ')}`
          ).join('\n')
        : 'No spikes detected';

      const diagnosticSummary = recentDiagnostics.slice(0, 5).map(d =>
        `- ${defang(d.error_type, 64)}/${defang(d.error_code, 64)}: ${d.error_count} errors affecting ${d.unique_users} users`
      ).join('\n');

      const emailBody = `
Error Monitoring Report - ${new Date().toISOString()}

${newCount} new incident(s) since the last mail for their error codes.

=== ERROR WAVES (one error, any visitor, Last 15 min) ===
${activeWaves.length} wave(s):

${waveDetails}

=== RECENT ERRORS (Last 15 min) ===
${allRecentErrors.length}${readCut ? '+' : ''} error(s) detected:

${errorSummary || 'No recent errors'}

=== ERROR SPIKES ===
${activeSpikes.length} user(s) with unusual error rates:

${spikeDetails}

=== ERROR SUMMARY (Last Hour) ===
${diagnosticSummary || 'No errors in the last hour'}

---
Resume Booster error monitoring (check-error-spikes): one mail per error code every 6 hours for a wave, and one for a visitor's spike.
      `.trim();

      // Each sender in turn until one is accepted; the last refusal is the one said.
      for (const from of SPIKE_SENDERS) {
        try {
          const emailRes = await fetch('https://api.resend.com/emails', {
            method: 'POST',
            headers: {
              'Authorization': `Bearer ${resendApiKey}`,
              'Content-Type': 'application/json'
            },
            body: JSON.stringify({
              from,
              to: adminEmail,
              subject: `[Error spike] ${activeSpikes.length} visitor(s), ${activeWaves.length} error wave(s) | ${allRecentErrors.length}${readCut ? '+' : ''} error(s) in 15 min`,
              text: emailBody
            })
          });

          if (!emailRes.ok) {
            mailSkipped = `send refused: HTTP ${emailRes.status}`;
            console.error(`Alert email refused from ${from}:`, (await emailRes.text()).slice(0, 200));
          } else {
            mailed = true;
            mailSkipped = null;
            console.log('Alert email sent successfully');
            break;
          }
        } catch (emailError) {
          mailSkipped = 'send threw';
          console.error('Email sending error:', emailError);
        }
      }
      // Nobody got it: every door it took goes back, so the next run tries
      // again rather than keeping quiet for six hours about a mail that never
      // left.
      if (!mailed) await giveBack(opened);
    }

    // Store detection results for historical tracking
    if (activeSpikes.length > 0) {
      await supabase.rpc('log_error_telemetry', {
        p_error_type: OWN_ROW_TYPE,
        p_error_code: 'SPIKES_DETECTED',
        p_error_message: `Detected ${activeSpikes.length} user error spikes`,
        p_context: {
          spikes: activeSpikes.map(s => ({
            visitor_id: s.visitor_id,
            count: s.recent_error_count,
            multiplier: s.spike_multiplier,
            types: s.recent_error_types
          })),
          checked_at: new Date().toISOString()
        },
        p_function_name: 'check-error-spikes'
      });
    }

    return new Response(
      JSON.stringify({
        success: true,
        checked_at: new Date().toISOString(),
        recent_errors_count: allRecentErrors.length,
        recent_errors: allRecentErrors.slice(0, 20),
        spikes_found: activeSpikes.length,
        waves_found: activeWaves.length,
        mailed,
        mail_skipped: mailSkipped,
        doors_opened: mailed ? opened : [],
        spikes: activeSpikes,
        waves,
        diagnostics: recentDiagnostics.slice(0, 10)
      }),
      { headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
    );

  } catch (error) {
    console.error('Error spike check failed:', error);
    const message = error instanceof Error ? error.message : 'Unknown error';
    return new Response(
      JSON.stringify({ error: message }),
      { status: 500, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
    );
  }
});
