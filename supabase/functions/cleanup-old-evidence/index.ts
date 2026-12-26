// =====================================================================
// cleanup-old-evidence Edge Function (Nightly Cron Job)
// =====================================================================
// Deletes ONLY staff-uploaded SOP evidence older than 3 days:
//   - Photos, videos, and signatures in `sop-evidence` and `sop-photos`
//   - Matching rows in `public.task_evidence` (photo / video / signature)
//   - Evidence keys inside `public.completions.step_completions`
//     (keeps the completion record, checkboxes, readings, timestamps, etc.)
//
// Strictly protected exclusions (NEVER deleted):
//   - `profiles` table (`avatar_url`, `photo_url`, or any profile images)
//   - SOP Builder reference files (`*/refs/*` in `sop-evidence`)
//   - Any path containing `avatar`, `avatars`, `profile`, `profiles`, or `refs`
//   - Any other storage bucket or non-media document files (`evidence_type = 'file'`)
//
// Protected by CRON_SECRET bearer header (fails closed if unset).
// Supports optional POST JSON body: { "dryRun": true, "retentionDays": 3 }
// =====================================================================

import { createClient } from "jsr:@supabase/supabase-js@2";

const ALLOWED_BUCKETS = new Set(["sop-evidence", "sop-photos"]);
const ALLOWED_EVIDENCE_TYPES = ["photo", "video", "signature"] as const;
const FORBIDDEN_PATH_SEGMENT_RE = /(^|\/)(refs|avatar|avatars|profile|profiles)(\/|$)/i;
const EVIDENCE_FILENAME_RE = /-(photo|video|signature)\.[a-z0-9]+$/i;

const COMPLETION_EVIDENCE_KEYS = [
  "photos",
  "photo_url",
  "photo_path",
  "photo_urls",
  "photo_paths",
  "video_url",
  "video_path",
  "signature_data",
  "signature_url",
  "signature_path",
] as const;

const STORAGE_REMOVE_BATCH_SIZE = 100;
const DB_BATCH_SIZE = 200;
const MAX_BATCHES_PER_RUN = 50;

function constantTimeEqual(a: string, b: string): boolean {
  const encoder = new TextEncoder();
  const ab = encoder.encode(a);
  const bb = encoder.encode(b);
  if (ab.length !== bb.length) return false;
  let diff = 0;
  for (let i = 0; i < ab.length; i += 1) {
    diff |= ab[i] ^ bb[i];
  }
  return diff === 0;
}

function jsonResponse(body: Record<string, unknown>, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json" },
  });
}

function normalizeAndValidatePath(rawPath: unknown): string | null {
  if (typeof rawPath !== "string") return null;
  const trimmed = rawPath.trim().replace(/^\/+/, "");
  if (!trimmed || trimmed.includes("..") || trimmed.includes("\\") || trimmed.includes(":")) return null;
  if (FORBIDDEN_PATH_SEGMENT_RE.test(trimmed)) return null;
  return trimmed;
}

function isDeletableEvidencePath(bucket: string, rawPath: unknown): string | null {
  if (!ALLOWED_BUCKETS.has(bucket)) return null;
  const clean = normalizeAndValidatePath(rawPath);
  if (!clean) return null;
  return clean;
}

function collectStepPaths(stepVal: Record<string, unknown>): string[] {
  const found: string[] = [];
  if (typeof stepVal.photo_path === "string" && stepVal.photo_path.trim()) {
    found.push(stepVal.photo_path.trim());
  }
  if (Array.isArray(stepVal.photo_paths)) {
    for (const p of stepVal.photo_paths) {
      if (typeof p === "string" && p.trim()) found.push(p.trim());
    }
  }
  if (Array.isArray(stepVal.photos)) {
    for (const item of stepVal.photos) {
      if (item && typeof item === "object" && typeof (item as { path?: unknown }).path === "string") {
        const p = (item as { path: string }).path.trim();
        if (p) found.push(p);
      }
    }
  }
  if (typeof stepVal.video_path === "string" && stepVal.video_path.trim()) {
    found.push(stepVal.video_path.trim());
  }
  if (typeof stepVal.signature_path === "string" && stepVal.signature_path.trim()) {
    found.push(stepVal.signature_path.trim());
  }
  return found;
}

function inferBucketsForPath(path: string): string[] {
  // Evidence uploads with `-photo/-video/-signature` go to sop-evidence first,
  // with sop-photos as fallback for photos. Legacy api.js uploads go to sop-photos.
  if (EVIDENCE_FILENAME_RE.test(path)) {
    return /-photo\.[a-z0-9]+$/i.test(path) ? ["sop-evidence", "sop-photos"] : ["sop-evidence"];
  }
  return ["sop-photos", "sop-evidence"];
}

function chunkArray<T>(items: T[], size: number): T[][] {
  const chunks: T[][] = [];
  for (let i = 0; i < items.length; i += size) {
    chunks.push(items.slice(i, i + size));
  }
  return chunks;
}

function stripStepEvidence(
  stepCompletions: Record<string, unknown>,
  nowIso: string,
): { next: Record<string, unknown>; changed: boolean; candidatePaths: string[] } {
  const next: Record<string, unknown> = { ...stepCompletions };
  const candidatePaths: string[] = [];
  let changed = false;

  for (const [stepKey, rawVal] of Object.entries(stepCompletions)) {
    if (!rawVal || typeof rawVal !== "object" || Array.isArray(rawVal)) continue;
    const stepObj = rawVal as Record<string, unknown>;
    const hasEvidenceKey = COMPLETION_EVIDENCE_KEYS.some((k) => k in stepObj);
    if (!hasEvidenceKey) continue;

    candidatePaths.push(...collectStepPaths(stepObj));

    const cleaned: Record<string, unknown> = { ...stepObj };
    for (const key of COMPLETION_EVIDENCE_KEYS) {
      delete cleaned[key];
    }
    cleaned.evidence_expired = true;
    cleaned.evidence_expired_at = nowIso;

    next[stepKey] = cleaned;
    changed = true;
  }

  return { next, changed, candidatePaths };
}

Deno.serve(async (req) => {
  if (req.method !== "POST") {
    return jsonResponse({ error: "Method not allowed" }, 405);
  }

  const cronSecret = (Deno.env.get("CRON_SECRET") || "").trim();
  if (!cronSecret) {
    return jsonResponse({ error: "CRON_SECRET is not configured on the server." }, 503);
  }

  const authHeader = req.headers.get("Authorization") || "";
  const provided = authHeader.startsWith("Bearer ") ? authHeader.slice(7).trim() : "";
  if (!provided || !constantTimeEqual(provided, cronSecret)) {
    return jsonResponse({ error: "Unauthorized" }, 401);
  }

  let dryRun = false;
  let retentionDays = 3;
  try {
    const rawBody = await req.text();
    if (rawBody.trim()) {
      const parsed = JSON.parse(rawBody) as { dryRun?: unknown; retentionDays?: unknown };
      dryRun = parsed?.dryRun === true;
      if (parsed?.retentionDays !== undefined) {
        const n = Number(parsed.retentionDays);
        if (!Number.isInteger(n) || n < 1 || n > 3650) {
          return jsonResponse({ error: "retentionDays must be an integer between 1 and 3650." }, 400);
        }
        retentionDays = n;
      }
    }
  } catch {
    return jsonResponse({ error: "Invalid JSON body." }, 400);
  }

  const supabaseUrl = Deno.env.get("SUPABASE_URL");
  const serviceRoleKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
  if (!supabaseUrl || !serviceRoleKey) {
    return jsonResponse({ error: "Missing Supabase server credentials." }, 500);
  }

  const adminClient = createClient(supabaseUrl, serviceRoleKey, {
    auth: { persistSession: false },
  });

  const now = new Date();
  const nowIso = now.toISOString();
  const cutoffIso = new Date(now.getTime() - retentionDays * 24 * 60 * 60 * 1000).toISOString();

  const bucketQueue = new Map<string, Set<string>>([
    ["sop-evidence", new Set<string>()],
    ["sop-photos", new Set<string>()],
  ]);

  const queuePath = (bucket: string, rawPath: unknown) => {
    const valid = isDeletableEvidencePath(bucket, rawPath);
    if (valid) bucketQueue.get(bucket)?.add(valid);
  };

  const errors: string[] = [];
  let updatedCompletions = 0;
  let deletedEvidenceRows = 0;
  let deletedStorageObjects = 0;
  let skippedProtectedCount = 0;
  let orphanedObjectsFound = 0;

  try {
    // ------------------------------------------------------------------
    // Step 1: Collect & strip expired photo/video/signature entries from
    //         `public.completions.step_completions`
    // ------------------------------------------------------------------
    const completionIdsToUpdate: Array<{ id: string; next: Record<string, unknown> }> = [];
    for (let batch = 0; batch < MAX_BATCHES_PER_RUN; batch += 1) {
      const { data: rows, error: compErr } = await adminClient.rpc(
        "list_expired_completions_with_evidence",
        { p_cutoff: cutoffIso, p_limit: DB_BATCH_SIZE },
      );

      if (compErr) {
        errors.push(`completions rpc: ${compErr.message}`);
        break;
      }
      if (!Array.isArray(rows) || rows.length === 0) break;

      const batchUpdates: Array<{ id: string; next: Record<string, unknown> }> = [];
      for (const row of rows) {
        const sc = row?.step_completions;
        if (!sc || typeof sc !== "object" || Array.isArray(sc)) continue;

        const { next, changed, candidatePaths } = stripStepEvidence(
          sc as Record<string, unknown>,
          nowIso,
        );
        for (const p of candidatePaths) {
          if (FORBIDDEN_PATH_SEGMENT_RE.test(p)) {
            skippedProtectedCount += 1;
            continue;
          }
          for (const bucket of inferBucketsForPath(p)) {
            queuePath(bucket, p);
          }
        }
        if (changed) {
          batchUpdates.push({ id: String(row.id), next });
        }
      }

      if (dryRun) {
        completionIdsToUpdate.push(...batchUpdates);
        // Avoid infinite loop in dryRun since DB rows are not modified
        break;
      }

      let progressInBatch = 0;
      for (const upd of batchUpdates) {
        const { error: updErr } = await adminClient
          .from("completions")
          .update({ step_completions: upd.next })
          .eq("id", upd.id);
        if (updErr) {
          errors.push(`completion update ${upd.id}: ${updErr.message}`);
        } else {
          updatedCompletions += 1;
          progressInBatch += 1;
        }
      }

      if (rows.length < DB_BATCH_SIZE || progressInBatch === 0) break;
    }

    if (dryRun) {
      updatedCompletions = completionIdsToUpdate.length;
    }

    // ------------------------------------------------------------------
    // Step 2: Collect & delete expired `public.task_evidence` rows
    //         (ONLY photo, video, signature — never 'file')
    // ------------------------------------------------------------------
    const evidenceIdsToDelete: string[] = [];
    for (let batch = 0; batch < MAX_BATCHES_PER_RUN; batch += 1) {
      const { data: evRows, error: evErr } = await adminClient
        .from("task_evidence")
        .select("id, storage_bucket, storage_path, evidence_type")
        .in("evidence_type", [...ALLOWED_EVIDENCE_TYPES])
        .in("storage_bucket", Array.from(ALLOWED_BUCKETS))
        .lt("created_at", cutoffIso)
        .order("created_at", { ascending: true })
        .limit(DB_BATCH_SIZE);

      if (evErr) {
        // Ignore gracefully if dynamic SOP table hasn't been created in an older deployment
        if (!/does not exist|schema cache/i.test(evErr.message)) {
          errors.push(`task_evidence query: ${evErr.message}`);
        }
        break;
      }
      if (!Array.isArray(evRows) || evRows.length === 0) break;

      const batchIds: string[] = [];
      for (const row of evRows) {
        const bucket = String(row.storage_bucket || "");
        const path = String(row.storage_path || "");
        if (FORBIDDEN_PATH_SEGMENT_RE.test(path)) {
          skippedProtectedCount += 1;
          continue;
        }
        if (ALLOWED_BUCKETS.has(bucket)) {
          queuePath(bucket, path);
          batchIds.push(String(row.id));
        }
      }

      if (dryRun) {
        evidenceIdsToDelete.push(...batchIds);
        break;
      }

      if (batchIds.length > 0) {
        const { error: delErr } = await adminClient
          .from("task_evidence")
          .delete()
          .in("id", batchIds);
        if (delErr) {
          errors.push(`task_evidence delete: ${delErr.message}`);
          break;
        }
        deletedEvidenceRows += batchIds.length;
      }

      if (evRows.length < DB_BATCH_SIZE || batchIds.length === 0) break;
    }

    if (dryRun) {
      deletedEvidenceRows = evidenceIdsToDelete.length;
    }

    // ------------------------------------------------------------------
    // Step 3: Sweep expired orphaned objects from `sop-evidence` and
    //         `sop-photos` via service-role-only SQL helper
    //         (excludes `refs`, `avatar`, `profile` paths & non-media files)
    // ------------------------------------------------------------------
    for (let batch = 0; batch < MAX_BATCHES_PER_RUN; batch += 1) {
      const { data: objRows, error: objErr } = await adminClient.rpc(
        "list_expired_sop_evidence_objects",
        { p_cutoff: cutoffIso, p_limit: 1000 },
      );

      if (objErr) {
        errors.push(`storage objects rpc: ${objErr.message}`);
        break;
      }
      if (!Array.isArray(objRows) || objRows.length === 0) break;

      for (const obj of objRows) {
        const bucket = String(obj.bucket_id || "");
        const name = String(obj.name || "");
        if (FORBIDDEN_PATH_SEGMENT_RE.test(name)) {
          skippedProtectedCount += 1;
          continue;
        }
        const before = bucketQueue.get(bucket)?.size || 0;
        queuePath(bucket, name);
        const after = bucketQueue.get(bucket)?.size || 0;
        if (after > before) orphanedObjectsFound += 1;
      }

      // Only one pass of discovery in this step; actual removals happen in Step 4
      break;
    }

    // ------------------------------------------------------------------
    // Step 4: Remove queued storage objects in batches of 100
    // ------------------------------------------------------------------
    const storagePlan: Record<string, number> = {};
    for (const [bucket, pathSet] of bucketQueue.entries()) {
      const paths = Array.from(pathSet);
      storagePlan[bucket] = paths.length;
      if (dryRun || paths.length === 0) continue;

      for (const batch of chunkArray(paths, STORAGE_REMOVE_BATCH_SIZE)) {
        const { data: removed, error: remErr } = await adminClient.storage
          .from(bucket)
          .remove(batch);
        if (remErr) {
          errors.push(`storage remove (${bucket}): ${remErr.message}`);
        } else {
          deletedStorageObjects += Array.isArray(removed) ? removed.length : 0;
        }
      }
    }

    return jsonResponse({
      ok: errors.length === 0,
      dryRun,
      retentionDays,
      cutoff: cutoffIso,
      queuedStorageObjectsByBucket: storagePlan,
      orphanedObjectsFound,
      deletedStorageObjects: dryRun ? 0 : deletedStorageObjects,
      updatedCompletions,
      deletedEvidenceRows,
      skippedProtectedCount,
      errors,
    });
  } catch (err) {
    console.error("cleanup-old-evidence failed:", err);
    return jsonResponse(
      { error: err instanceof Error ? err.message : "Unexpected cleanup error" },
      500,
    );
  }
});
