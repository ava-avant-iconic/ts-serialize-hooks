/**
 * ts-serialize-hooks
 *
 * TypeScript serialization with before/after transform hooks.
 * Encrypt fields, parse dates, coerce types during JSON serialize/deserialize.
 */

// ---------------------------------------------------------------------------
// Types
// ---------------------------------------------------------------------------

/** A field-level hook applied during serialization (toJSON). */
export type SerializeHook = (value: unknown, key: string) => unknown;

/** A field-level hook applied during deserialization (fromJSON). */
export type DeserializeHook = (value: unknown, key: string) => unknown;

/** A hook applied to the entire object after all field hooks have run. */
export type AfterHook = (obj: Record<string, unknown>) => Record<string, unknown>;

/** Configuration for a single field. */
export interface FieldConfig {
  /** Hook applied when serializing this field to JSON. */
  onSerialize?: SerializeHook;
  /** Hook applied when deserializing this field from JSON. */
  onDeserialize?: DeserializeHook;
  /** If true, this field is omitted from serialized output. */
  hidden?: boolean;
}

/** Configuration for the Serializr instance. */
export interface SerializrConfig {
  /** Map of field name → field config or a hook applied to every field. */
  fields?: Record<string, FieldConfig | SerializeHook>;
  /** Default serialize hook applied to fields without an explicit config. */
  defaultSerialize?: SerializeHook;
  /** Default deserialize hook applied to fields without an explicit config. */
  defaultDeserialize?: DeserializeHook;
  /** Hook applied to the full object after serialization. */
  afterSerialize?: AfterHook;
  /** Hook applied to the full object after deserialization. */
  afterDeserialize?: AfterHook;
}

/** A class decorator/mixin result that adds toJSON / fromJSON. */
export interface Serializable<T> {
  toJSON(): Record<string, unknown>;
  fromJSON(json: Record<string, unknown>): T;
}

// ---------------------------------------------------------------------------
// Built-in hooks
// ---------------------------------------------------------------------------

/** Serialize a Date to ISO string; deserialize a string back to Date. */
export const dateHook: FieldConfig = {
  onSerialize: (value: unknown): string => {
    if (value instanceof Date) return value.toISOString();
    return String(value);
  },
  onDeserialize: (value: unknown): Date => {
    if (value instanceof Date) return value;
    return new Date(value as string | number);
  },
};

/** Strip a field from serialized output (passwords, secrets, etc.). */
export const hideHook: FieldConfig = {
  hidden: true,
};

/** Transform a value to undefined if it is null/undefined (strip nulls). */
export const stripNullHook: FieldConfig = {
  onSerialize: (value: unknown): unknown => (value ?? undefined),
  onDeserialize: (value: unknown): unknown => (value ?? undefined),
};

// ---------------------------------------------------------------------------
// Serializr class
// ---------------------------------------------------------------------------

/**
 * Core serialization engine.
 *
 * @example
 * ```ts
 * const s = new Serializr({
 *   fields: {
 *     createdAt: dateHook,
 *     password: hideHook,
 *     email: (v) => (v as string).toLowerCase(),
 *   },
 * });
 *
 * const json = s.serialize({ createdAt: new Date(), password: 'secret', email: 'Hi@Example.com' });
 * // => { createdAt: '2026-04-23T...', email: 'hi@example.com' }
 * ```
 */
export class Serializr<T = Record<string, unknown>> {
  private readonly config: SerializrConfig;

  constructor(config: SerializrConfig = {}) {
    this.config = config;
  }

  // -----------------------------------------------------------------------
  // Serialize (object → plain JSON-safe object)
  // -----------------------------------------------------------------------

  /**
   * Serialize an object to a JSON-safe plain object.
   * Applies field-level `onSerialize` hooks and `hidden` flag.
   * Finally runs `afterSerialize` on the result.
   */
  serialize(obj: T): Record<string, unknown> {
    const fields = this.config.fields ?? {};
    const result: Record<string, unknown> = {};

    for (const [key, rawValue] of Object.entries(obj as Record<string, unknown>)) {
      const fieldCfg = fields[key];

      // Resolve FieldConfig (may be a bare SerializeHook shorthand)
      const resolved: FieldConfig | undefined =
        typeof fieldCfg === 'function' ? { onSerialize: fieldCfg } : fieldCfg;

      // Hidden fields are omitted from output
      if (resolved?.hidden) continue;

      let value = rawValue;

      // Field-specific serialize hook
      if (resolved?.onSerialize) {
        value = resolved.onSerialize(value, key);
      } else if (this.config.defaultSerialize) {
        value = this.config.defaultSerialize(value, key);
      }

      result[key] = value;
    }

    if (this.config.afterSerialize) {
      return this.config.afterSerialize(result);
    }

    return result;
  }

  // -----------------------------------------------------------------------
  // Deserialize (plain JSON object → typed object)
  // -----------------------------------------------------------------------

  /**
   * Deserialize a plain JSON object back into a typed object.
   * Applies field-level `onDeserialize` hooks and `afterDeserialize`.
   */
  deserialize(json: Record<string, unknown>): T {
    const fields = this.config.fields ?? {};
    const result: Record<string, unknown> = {};

    for (const [key, rawValue] of Object.entries(json)) {
      const fieldCfg = fields[key];

      const resolved: FieldConfig | undefined =
        typeof fieldCfg === 'function' ? { onSerialize: fieldCfg } : fieldCfg;

      let value = rawValue;

      // Field-specific deserialize hook
      if (resolved?.onDeserialize) {
        value = resolved.onDeserialize(value, key);
      } else if (this.config.defaultDeserialize) {
        value = this.config.defaultDeserialize(value, key);
      }

      result[key] = value;
    }

    if (this.config.afterDeserialize) {
      return this.config.afterDeserialize(result) as T;
    }

    return result as T;
  }

  // -----------------------------------------------------------------------
  // Convenience: JSON string helpers
  // -----------------------------------------------------------------------

  /** Serialize to a JSON string. */
  toJSON(obj: T, replacer?: (key: string, value: unknown) => unknown, space?: string | number): string {
    const plain = this.serialize(obj);
    return JSON.stringify(plain, replacer as never, space);
  }

  /** Deserialize from a JSON string. */
  fromJSON(json: string): T {
    return this.deserialize(JSON.parse(json));
  }
}

// ---------------------------------------------------------------------------
// Utility: create a mixin that adds toJSON / static fromJSON to any class
// ---------------------------------------------------------------------------

/**
 * Mix `toJSON` (instance) and `fromJSON` (static) methods into a class
 * using the given Serializr config.
 *
 * @example
 * ```ts
 * interface User {
 *   name: string;
 *   createdAt: Date;
 *   password: string;
 * }
 *
 * @withSerializable<User>({
 *   fields: {
 *     createdAt: dateHook,
 *     password: hideHook,
 *   },
 * })
 * class UserEntity {
 *   name!: string;
 *   createdAt!: Date;
 *   password!: string;
 * }
 *
 * const u = new UserEntity();
 * u.name = 'Marc';
 * u.createdAt = new Date();
 * u.password = 'hunter2';
 *
 * const json = u.toJSON();   // { name: 'Marc', createdAt: '...' }
 * const u2 = UserEntity.fromJSON(json);  // instanceof UserEntity
 * ```
 */
/**
 * Decorator that adds `toJSON()` instance method and `fromJSON()` static method
 * to a class using the provided Serializr config.
 *
 * @example
 * ```ts
 * interface User {
 *   name: string;
 *   createdAt: Date;
 *   password: string;
 * }
 *
 * @withSerializable<User>({ fields: { createdAt: dateHook, password: hideHook } })
 * class UserEntity {
 *   name!: string;
 *   createdAt!: Date;
 *   password!: string;
 * }
 *
 * const u = new UserEntity();
 * u.name = 'Marc';
 * u.createdAt = new Date();
 * u.password = 'hunter2';
 *
 * const json = u.toJSON();   // { name: 'Marc', createdAt: '...' }
 * const u2 = UserEntity.fromJSON(json);
 * ```
 */
export function withSerializable<T>(config: SerializrConfig) {
  const serializer = new Serializr<T>(config);

  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  return function <C extends new (...args: any[]) => T>(ctor: C): any {
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const base = ctor as any;

    return class extends base {
      toJSON(): Record<string, unknown> {
        return serializer.serialize(this as unknown as T);
      }

      static fromJSON(json: Record<string, unknown>): T {
        const obj = serializer.deserialize(json);
        const instance = new (this as any)();
        Object.assign(instance, obj);
        return instance;
      }
    };
  };
}
