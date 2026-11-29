import { z } from "zod";
import { AVAILABILITY_STATUSES, EVENT_STATUSES, MAX_SLOT_NAME, MAX_SLOTS, ROLE_ID_RE, SLOT_FIELDS } from "./constants";
import { PERMISSION_IDS, ROLE_COLORS } from "./auth/permissions";

export const roleIdSchema = z.string().regex(ROLE_ID_RE, "Invalid role");
import { isIsoDate } from "./time";

/** Zod schemas for every server input. */

export const idSchema = z
  .string()
  .trim()
  .min(1)
  .max(64)
  .regex(/^[A-Za-z0-9-]+$/, "Invalid id");
export const isoDateSchema = z.string().refine(isIsoDate, "Invalid date (YYYY-MM-DD)");

const shortText = (max: number) => z.string().trim().max(max);

/** PIN (4–6 digits) or a password (8–64 chars). */
export const secretSchema = z
  .string()
  .min(4)
  .max(64)
  .refine((v) => /^\d{4,6}$/.test(v) || v.length >= 8, "Use a 4–6 digit PIN or a password of at least 8 characters");

export const loginSchema = z.object({
  userId: idSchema,
  secret: z.string().min(1).max(64),
});

const slotValuesSchema = z.object({
  song_title: shortText(200),
  artist_version: shortText(200),
  key: shortText(12),
  song_leader: shortText(100),
  link: z
    .string()
    .trim()
    .max(1000)
    .refine((v) => v === "" || /^https?:\/\//i.test(v), "Links must start with http:// or https://"),
  notes: shortText(1000),
});

const expectedSchema = z.object(
  Object.fromEntries(SLOT_FIELDS.map((f) => [f, z.string().max(2000)])) as Record<(typeof SLOT_FIELDS)[number], z.ZodString>,
);

export const saveLineupSchema = z.object({
  eventId: idSchema,
  slots: z
    .array(
      z.object({
        slotOrder: z.number().int().min(1).max(MAX_SLOTS),
        values: slotValuesSchema,
        expected: expectedSchema,
      }),
    )
    .min(1)
    .max(MAX_SLOTS),
  worshipLeader: z.object({ value: shortText(100), expected: z.string().max(200) }).optional(),
  publish: z.boolean().optional(),
});

export const setLeaderSchema = z.object({
  eventId: idSchema,
  name: shortText(100),
  expected: z.string().max(200),
});

export const setStatusSchema = z.object({ eventId: idSchema, status: z.enum(EVENT_STATUSES) });

export const slotNamesSchema = z
  .array(z.string().trim().min(1, "Slot names can't be empty").max(MAX_SLOT_NAME))
  .min(1, "A service needs at least one song slot")
  .max(MAX_SLOTS, `A service can have at most ${MAX_SLOTS} song slots`);

/** Each mode may pass its own slot list; otherwise the service type's defaults are used. */
export const createEventsSchema = z.discriminatedUnion("mode", [
  z.object({
    mode: z.literal("single"),
    date: isoDateSchema,
    eventType: z.string().trim().min(1).max(40),
    title: shortText(80).optional(),
    slots: slotNamesSchema.optional(),
  }),
  z.object({
    mode: z.literal("dates"),
    eventType: z.string().trim().min(1).max(40),
    dates: z
      .array(z.object({ date: isoDateSchema, title: shortText(80).optional() }))
      .min(1, "Pick at least one date")
      .max(60, "Add at most 60 dates at a time"),
    slots: slotNamesSchema.optional(),
  }),
  z.object({
    mode: z.literal("special"),
    dates: z.array(isoDateSchema).min(1, "Pick at least one date").max(60, "Add at most 60 dates at a time"),
    title: shortText(80).min(2, "Give the service a name"),
    slots: slotNamesSchema.optional(),
  }),
  z.object({ mode: z.literal("sundays"), year: z.number().int().min(2024).max(2100), slots: slotNamesSchema.optional() }),
  z.object({
    mode: z.literal("sundays-month"),
    year: z.number().int().min(2024).max(2100),
    month: z.number().int().min(1).max(12),
    slots: slotNamesSchema.optional(),
  }),
  z.object({ mode: z.literal("sambang-gabi"), year: z.number().int().min(2024).max(2100), slots: slotNamesSchema.optional() }),
]);

/** A service's slots after editing: existing slots keep their id; new ones have none. */
export const editSlotsSchema = z.object({
  eventId: idSchema,
  slots: z
    .array(z.object({ id: idSchema.optional(), name: z.string().trim().min(1, "Slot names can't be empty").max(MAX_SLOT_NAME) }))
    .min(1, "A service needs at least one song slot")
    .max(MAX_SLOTS, `A service can have at most ${MAX_SLOTS} song slots`),
});

export const duplicateSchema = z.object({ sourceEventId: idSchema, targetEventId: idSchema });

export const slidesReadySchema = z.object({ slotId: idSchema, ready: z.boolean() });

export const availabilitySchema = z.object({
  eventId: idSchema,
  status: z.enum(AVAILABILITY_STATUSES),
  note: shortText(300).default(""),
});

export const songSchema = z.object({
  title: shortText(200).min(1, "Title is required"),
  artist: shortText(200).default(""),
  defaultKey: shortText(12).default(""),
  chordsUrl: z
    .string()
    .trim()
    .max(1000)
    .refine((v) => v === "" || /^https?:\/\//i.test(v), "Links must start with http:// or https://")
    .default(""),
  lyrics: z.string().max(20000).default(""),
  chordpro: z.string().max(40000).default(""),
});

/** Rows per import request; the browser splits bigger files (and stays under the 1 MB request limit). */
export const IMPORT_CHUNK_MAX = 500;

export const importSongsSchema = z.object({
  songs: z.array(songSchema).min(1, "No songs to import").max(IMPORT_CHUNK_MAX),
  updateExisting: z.boolean(),
});

export const addUserSchema = z.object({
  name: shortText(80).min(2, "Name is required"),
  role: roleIdSchema,
  secret: secretSchema,
});

export const updateUserSchema = z.object({
  id: idSchema,
  name: shortText(80).min(2).optional(),
  role: roleIdSchema.optional(),
  active: z.boolean().optional(),
  secret: secretSchema.optional(),
});

export const roleSchema = z.object({
  /** Empty for a new role: the id is made from the name. */
  id: z.union([roleIdSchema, z.literal("")]).default(""),
  label: z.string().trim().min(2, "Give the role a name").max(40),
  color: z.enum(ROLE_COLORS),
  permissions: z.array(z.enum(PERMISSION_IDS)).max(PERMISSION_IDS.length),
  showOnLogin: z.boolean(),
});

export const serviceTypeSchema = z.object({
  /** Empty for a new type. */
  id: z.string().max(40).default(""),
  label: z.string().trim().min(2, "Give the service type a name").max(40),
  color: z.enum(ROLE_COLORS),
  defaultSlots: slotNamesSchema,
});
