// @ts-nocheck
export interface ZodMiniType<T = unknown> {
  parse(value: unknown): any;
  safeParse(value: unknown): { success: boolean; data: any; error: Error };
  optional(): ZodMiniType<T | undefined>;
  nullable(): ZodMiniType<T | null>;
  check(...checks: unknown[]): ZodMiniType<T>;
}
type Infer<S> = S extends ZodMiniType<infer T> ? T : never;
export type infer<_S> = any;
export type ObjectShape = Record<string, ZodMiniType>;
type ObjectOutput<S extends ObjectShape> = { [K in keyof S as undefined extends Infer<S[K]> ? never : K]: Infer<S[K]> } & { [K in keyof S as undefined extends Infer<S[K]> ? K : never]?: Infer<S[K]> };
const fail = (name: string): never => { throw new Error(`Expected ${name}`); };
const make = <T>(read: (value: unknown) => T): ZodMiniType<T> => ({
  parse: read,
  safeParse(value) { try { return { success: true, data: read(value), error: new Error() }; } catch (error) { return { success: false, data: undefined as T, error: error as Error }; } },
  optional() { return make((value) => value === undefined ? undefined : read(value)); },
  nullable() { return make((value) => value === null ? null : read(value)); },
  check(...checks) { return make((value) => { const data = read(value); for (const check of checks) if (typeof check === "function") check(data); return data; }); },
});
export const string = (): ZodMiniType<string> => make((value) => typeof value === "string" ? value : fail("string"));
export const number = (): ZodMiniType<number> => make((value) => typeof value === "number" && Number.isFinite(value) ? value : fail("number"));
export const boolean = (): ZodMiniType<boolean> => make((value) => typeof value === "boolean" ? value : fail("boolean"));
export const unknown = (): ZodMiniType<unknown> => make((value) => value);
export const literal = <T>(wanted: T): ZodMiniType<T> => make((value) => value === wanted ? wanted : fail(String(wanted)));
const enumSchema = <T extends readonly string[]>(values: T): ZodMiniType<T[number]> => make((value) => values.includes(value as never) ? value as T[number] : fail(values.join(" or ")));
export { enumSchema as enum };
export const array = <S extends ZodMiniType>(item: S): ZodMiniType<Infer<S>[]> => make((value) => Array.isArray(value) ? value.map((one) => item.parse(one)) : fail("array"));
export const optional = <S extends ZodMiniType>(item: S): ZodMiniType<Infer<S> | undefined> => item.optional();
export const nullable = <S extends ZodMiniType>(item: S): ZodMiniType<Infer<S> | null> => item.nullable();
export interface ZodMiniObject<S extends ObjectShape> extends ZodMiniType<ObjectOutput<S>> { shape: S; }
export const object = <S extends ObjectShape>(shape: S): ZodMiniObject<S> => { const schema = make((value) => { if (typeof value !== "object" || value === null || Array.isArray(value)) return fail("object"); const out: Record<string, unknown> = {}; for (const [key, item] of Object.entries(shape)) { const got = item.safeParse((value as Record<string, unknown>)[key]); if (!got.success) throw got.error; if (got.data !== undefined) out[key] = got.data; } return out as ObjectOutput<S>; }) as ZodMiniObject<S>; schema.shape = shape; return schema; };
export const looseObject = <S extends ObjectShape>(shape: S): ZodMiniObject<S> => { const schema = object(shape); const parse = schema.parse.bind(schema); schema.parse = (value) => ({ ...(value as object), ...parse(value) }); return schema; };
export const union = <S extends readonly ZodMiniType[]>(schemas: S): ZodMiniType<Infer<S[number]>> => make((value) => { for (const schema of schemas) { const got = schema.safeParse(value); if (got.success) return got.data; } return fail("union"); });
export const discriminatedUnion = <K extends string, S extends readonly ZodMiniObject<any>[]>(key: K, schemas: S): ZodMiniType<Infer<S[number]>> => make((value) => { const schema = schemas.find((one) => one.shape[key]?.safeParse((value as any)?.[key]).success); return schema ? schema.parse(value) : fail("discriminator"); });
export const lazy = <S extends ZodMiniType>(get: () => S): ZodMiniType<Infer<S>> => make((value) => get().parse(value));
export const transform = <T>(fn: (value: unknown) => T): ZodMiniType<T> => make(fn);
export const pipe = <A, B>(first: ZodMiniType<A>, second: ZodMiniType<B>): ZodMiniType<B> => make((value) => second.parse(first.parse(value)));
const catchSchema = <S extends ZodMiniType>(schema: S, fallback: Infer<S>): ZodMiniType<Infer<S>> => make((value) => { const got = schema.safeParse(value); return got.success ? got.data : fallback; });
export { catchSchema as catch };
export const uuid = (): ZodMiniType<string> => make((value) => typeof value === "string" && /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(value) ? value : fail("uuid"));
