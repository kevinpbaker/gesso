import { channelSchema, type JsonSchema } from '../channel/ChannelSchema';
import type { ChannelToken } from '../channel/ChannelToken';

/**
 * A description's first sentence: up to the first `.`, `!` or `?` that a
 * space and a capital, a bracket, a quote or a backtick follow, or the
 * end. "e.g. x", "1.5" and "`a.b`" are not ends. Whitespace runs become
 * one space.
 */
export function firstSentence(text: string): string {
  const flat = text.replace(/\s+/g, ' ').trim();
  const end = /[.!?](?=\s+[A-Z(`"“'[]|\s*$)/.exec(flat);
  return end === null ? flat : flat.slice(0, end.index + 1);
}

/** The keys of a schema that hold schemas, one, a list or a map of them: where `briefSchema` goes down. */
const ONE = ['items', 'additionalProperties', 'not', 'if', 'then', 'else', 'contains'] as const;
const MANY = ['prefixItems', 'anyOf', 'oneOf', 'allOf'] as const;
const MAPS = ['properties', '$defs', 'definitions', 'patternProperties'] as const;

/**
 * A view's schema as its tool lists it: each field (a key of the view)
 * with its type and the first sentence of its description, and what is
 * inside a field with its types alone. A view tool's outputSchema is in
 * the tool list an agent reads before its first call, and each field's
 * whole prose there, its items' and their fields' too, made one
 * application's view schema 17 KB, paid by every session (round-5 tools
 * score). The prose is still the application's to serve: `viewFieldsText`.
 */
export function briefSchema(schema: JsonSchema): JsonSchema {
  const brief = described(schema, 'brief', 'none');
  const fields = schema.properties;
  if (typeof fields === 'object' && fields !== null) {
    brief.properties = Object.fromEntries(
      Object.entries(fields as Record<string, unknown>).map(([name, field]) => [
        name,
        typeof field === 'object' && field !== null ? described(field as JsonSchema, 'brief', 'none') : field
      ])
    );
  }
  return brief as JsonSchema;
}

/**
 * The schema with its own description as `own` says (whole, its first
 * sentence, or none) and every description inside it as `inner` says.
 */
function described(schema: JsonSchema, own: 'brief' | 'none', inner: 'brief' | 'none' = own): Record<string, unknown> {
  const out: Record<string, unknown> = { ...schema };
  if (typeof schema.description === 'string') {
    if (own === 'brief') out.description = firstSentence(schema.description);
    else delete out.description;
  }
  const down = (each: unknown) =>
    typeof each === 'object' && each !== null && !Array.isArray(each) ? described(each as JsonSchema, inner) : each;
  for (const key of ONE) {
    if (schema[key] !== undefined) out[key] = down(schema[key]);
  }
  for (const key of MANY) {
    const list = schema[key];
    if (Array.isArray(list)) out[key] = list.map(down);
  }
  for (const key of MAPS) {
    const map = schema[key];
    if (typeof map === 'object' && map !== null) {
      out[key] = Object.fromEntries(
        Object.entries(map as Record<string, unknown>).map(([name, each]) => [name, down(each)])
      );
    }
  }
  return out;
}

/**
 * Each field of a channel's view an agent reads, with its whole
 * description, one per line: `requests[].kind: …` for a field of a
 * list's items, `byId.*.name: …` for one of a map's values. Undefined
 * when nothing described the channel. What `briefSchema` leaves out of
 * the view tool's outputSchema, for the application to serve where an
 * agent reads its guides.
 */
export function viewFieldsText(token: ChannelToken<object, object>): string | undefined {
  const schema = channelSchema(token);
  if (schema === undefined) {
    return undefined;
  }
  const hidden = new Set(schema.hidden ?? []);
  const lines: string[] = [];
  for (const [key, field] of Object.entries((schema.view.properties as Record<string, JsonSchema> | undefined) ?? {})) {
    if (!hidden.has(key)) {
      fieldLines(field, key, 0, lines);
    }
  }
  return lines.join('\n');
}

function fieldLines(schema: JsonSchema, path: string, depth: number, lines: string[]): void {
  if (typeof schema.description === 'string' && schema.description.trim() !== '') {
    lines.push(`${'  '.repeat(depth)}${path}: ${schema.description.replace(/\s+/g, ' ').trim()}`);
  }
  const inner = depth + (typeof schema.description === 'string' ? 1 : 0);
  for (const [key, field] of Object.entries((schema.properties as Record<string, JsonSchema> | undefined) ?? {})) {
    fieldLines(field, `${path}.${key}`, inner, lines);
  }
  if (typeof schema.items === 'object' && schema.items !== null && !Array.isArray(schema.items)) {
    fieldLines(schema.items as JsonSchema, `${path}[]`, inner, lines);
  }
  if (typeof schema.additionalProperties === 'object' && schema.additionalProperties !== null) {
    fieldLines(schema.additionalProperties as JsonSchema, `${path}.*`, inner, lines);
  }
  for (const key of ['anyOf', 'oneOf'] as const) {
    const options = schema[key];
    if (Array.isArray(options)) {
      for (const option of options) {
        if (typeof option === 'object' && option !== null) {
          fieldLines(option as JsonSchema, path, inner, lines);
        }
      }
    }
  }
}
