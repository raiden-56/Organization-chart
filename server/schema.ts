import { z } from "zod";
import type { Command } from "../src/features/organization/model/commands";

/** Everything a browser sends is checked here before any of it is used. */

/** Records are plain objects, so "constructor" or "__proto__" as a key would reach built-ins. */
const key = z.string().trim().min(1).max(100).refine((v) => !(v in {}), "This ID can't be used");
const text = (max: number) => z.string().max(max);
const list = z.array(key).max(50_000);
const color = z.string().regex(/^#[0-9a-f]{6}$/i);
const PHOTO = /^\/api\/photos\/[0-9a-f]{64}$/;
const image = z.string().max(200_000).refine((v) => v === "" || PHOTO.test(v) || /^data:image\/(jpeg|png|webp);base64,[A-Za-z0-9+/]+=*$/.test(v), "Use a JPEG, PNG or WebP picture");
const date = z.string().refine((v) => v === "" || /^\d{4}-\d{2}-\d{2}$/.test(v), "Use a date such as 2024-03-01");

const personFields = {
  name: text(200), email: text(254), title: text(200), department: text(100).refine((v) => !v || !(v.trim() in {}), "This department name can't be used"),
  location: text(200), managerId: key.nullable(), dottedIds: z.array(key).max(50), teamIds: z.array(key).max(200),
  status: z.enum(["active", "leave", "open"]), image, phone: text(60), startDate: date, about: text(600),
};
const somePerson = z.object({ id: text(100), ...personFields }).partial();
const person = z.object({ id: key, ...personFields }).partial({ image: true, phone: true, startDate: true, about: true });
const teamFields = { name: text(200), managerId: key.nullable(), department: text(100), description: text(1000) };
const team = z.object({ id: key, ...teamFields });

const patch = z.object({
  people: z.record(key, person.nullable()), teams: z.record(key, team.nullable()),
  departments: z.record(key, color).optional(), adminIds: z.array(key).max(1000).optional(),
});

const removal = z.discriminatedUnion("mode", [z.object({ mode: z.literal("open") }), z.object({ mode: z.literal("reassign"), toId: key.nullable() })]);

export const command: z.ZodType<Command> = z.discriminatedUnion("type", [
  z.object({ type: z.literal("addPerson"), person: somePerson }),
  z.object({ type: z.literal("editPerson"), id: key, set: somePerson.omit({ id: true }) }),
  z.object({ type: z.literal("editProfile"), set: z.object({ phone: personFields.phone, location: personFields.location, about: personFields.about, image }).partial() }),
  z.object({ type: z.literal("movePeople"), ids: list, managerId: key.nullable(), teamId: key.nullish() }),
  z.object({ type: z.literal("removePerson"), id: key, plan: removal }),
  z.object({ type: z.literal("saveTeam"), id: key.optional(), set: z.object(teamFields).omit({ department: true }).partial(), add: list, remove: list }),
  z.object({ type: z.literal("removeTeam"), id: key }),
  z.object({ type: z.literal("switchTeam"), personId: key, from: key.nullable(), to: key.nullable() }),
  z.object({ type: z.literal("setDepartment"), ids: list, department: personFields.department }),
  z.object({ type: z.literal("saveDepartment"), from: text(100), to: text(100), color }),
  z.object({ type: z.literal("removeDepartment"), name: key }),
  z.object({ type: z.literal("renameOrg"), company: text(100) }),
  z.object({ type: z.literal("setAdmins"), add: list, remove: list }),
  z.object({ type: z.literal("import"), rev: z.number(), after: patch, file: text(200) }),
  z.object({ type: z.literal("undo"), id: key }),
  z.object({
    type: z.literal("ask"),
    request: z.object({
      kind: z.enum(["add", "move", "remove"]), personId: key.optional(), personName: text(200), managerId: key.nullish(), teamId: key.nullish(),
      person: somePerson.omit({ id: true, image: true }).optional(), note: text(2000),
    }),
  }),
  z.object({ type: z.literal("decide"), id: key, status: z.enum(["approved", "declined", "withdrawn"]), reply: text(2000) }),
]);

export const choices = z.record(z.string().max(300).refine((v) => !(v in {})), z.enum(["plan", "live"]));
export const planId = z.string().max(60);
export const password = z.string().max(500);
export const email = z.string().trim().max(254);
