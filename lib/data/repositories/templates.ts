import {
  actionTemplatePayloadSchema,
  goalTemplatePayloadSchema,
} from '@/lib/data/template-helpers';
import type { CreateTemplateInput, RepoWriteOptions } from '@/lib/data/types';
import { createTemplateSchema } from '@/lib/data/validators';
import type { MirrorDatabase } from '@/lib/db/schema';
import type { Json, TemplateRow } from '@/lib/supabase/types';
import {
  generateUuid,
  getActiveUserId,
  resolveActiveUserId,
  resolveNowIso,
  softDeleteRow,
  upsertRowWithOutbox,
} from './base';

export const templatesRepository = {
  async create(
    db: MirrorDatabase,
    input: CreateTemplateInput,
    opts?: RepoWriteOptions,
  ): Promise<TemplateRow> {
    const parsed = createTemplateSchema.parse(input);
    const validatedPayload =
      parsed.kind === 'goal'
        ? goalTemplatePayloadSchema.parse(parsed.payload)
        : actionTemplatePayloadSchema.parse(parsed.payload);
    const nowIso = resolveNowIso(opts);
    const userId = await resolveActiveUserId(db, opts);

    const row: TemplateRow = {
      id: parsed.id ?? generateUuid(),
      user_id: userId,
      name: parsed.name,
      kind: parsed.kind,
      payload: validatedPayload as unknown as Json,
      created_at: nowIso,
      updated_at: nowIso,
      deleted_at: null,
      server_updated_at: nowIso,
      sync_seq: 0,
    };

    return upsertRowWithOutbox(db, 'templates', row, opts);
  },

  async listActive(
    db: MirrorDatabase,
    userId?: string,
  ): Promise<TemplateRow[]> {
    const uid = userId ?? (await getActiveUserId(db));
    const rows = await db.templates.where('user_id').equals(uid).toArray();
    return rows
      .filter((t) => t.deleted_at === null)
      .sort((a, b) =>
        b.created_at !== a.created_at
          ? b.created_at.localeCompare(a.created_at)
          : b.id.localeCompare(a.id),
      );
  },

  async softDelete(
    db: MirrorDatabase,
    templateId: string,
    opts?: RepoWriteOptions,
  ): Promise<TemplateRow | null> {
    return softDeleteRow(db, 'templates', templateId, opts);
  },
};
