import {
  Serializr,
  dateHook,
  hideHook,
  stripNullHook,
  withSerializable,
} from './index';

// ---------------------------------------------------------------------------
// Serializr – serialize
// ---------------------------------------------------------------------------

describe('Serializr', () => {
  it('passes through values when no hooks are configured', () => {
    const s = new Serializr();
    const result = s.serialize({ a: 1, b: 'hello' });
    expect(result).toEqual({ a: 1, b: 'hello' });
  });

  it('applies field-specific onSerialize hooks', () => {
    const s = new Serializr<{ name: string; email: string }>({
      fields: {
        email: {
          onSerialize: (v) => (v as string).toLowerCase(),
        },
      },
    });

    const result = s.serialize({ name: 'Marc', email: 'Hi@Example.com' });
    expect(result.email).toBe('hi@example.com');
    expect(result.name).toBe('Marc');
  });

  it('accepts a bare function as a field config (shorthand serialize hook)', () => {
    const s = new Serializr<{ tag: string }>({
      fields: {
        tag: (v) => (v as string).toUpperCase(),
      },
    });

    const result = s.serialize({ tag: 'hello' });
    expect(result.tag).toBe('HELLO');
  });

  it('omits hidden fields from serialized output', () => {
    const s = new Serializr<{ name: string; password: string }>({
      fields: {
        password: hideHook,
      },
    });

    const result = s.serialize({ name: 'Marc', password: 'secret123' });
    expect(result).toEqual({ name: 'Marc' });
    expect(result).not.toHaveProperty('password');
  });

  it('applies defaultSerialize to fields without explicit config', () => {
    const s = new Serializr<{ x: number; y: number }>({
      defaultSerialize: (v) => (v as number) * 2,
    });

    const result = s.serialize({ x: 3, y: 5 });
    expect(result).toEqual({ x: 6, y: 10 });
  });

  it('prefers field-specific hook over defaultSerialize', () => {
    const s = new Serializr<{ a: number; b: number }>({
      fields: {
        a: { onSerialize: (v) => (v as number) * 10 },
      },
      defaultSerialize: (v) => (v as number) * 2,
    });

    const result = s.serialize({ a: 1, b: 1 });
    expect(result).toEqual({ a: 10, b: 2 });
  });

  it('applies afterSerialize hook to the full result', () => {
    const s = new Serializr<{ name: string }>({
      afterSerialize: (obj) => ({ ...obj, _version: 1 }),
    });

    const result = s.serialize({ name: 'test' });
    expect(result).toEqual({ name: 'test', _version: 1 });
  });
});

// ---------------------------------------------------------------------------
// Serializr – deserialize
// ---------------------------------------------------------------------------

describe('Serializr deserialize', () => {
  it('passes through values when no hooks are configured', () => {
    const s = new Serializr();
    const result = s.deserialize({ a: 1, b: 'hello' });
    expect(result).toEqual({ a: 1, b: 'hello' });
  });

  it('applies field-specific onDeserialize hooks', () => {
    const s = new Serializr<{ count: number }>({
      fields: {
        count: {
          onDeserialize: (v) => Number(v),
        },
      },
    });

    const result = s.deserialize({ count: '42' });
    expect(result.count).toBe(42);
  });

  it('applies defaultDeserialize to fields without explicit config', () => {
    const s = new Serializr<{ x: string; y: string }>({
      defaultDeserialize: (v) => String(v).trim(),
    });

    const result = s.deserialize({ x: '  hello  ', y: '  world ' });
    expect(result).toEqual({ x: 'hello', y: 'world' });
  });

  it('applies afterDeserialize hook to the full result', () => {
    const s = new Serializr<{ name: string }>({
      afterDeserialize: (obj) => ({ ...obj, deserialized: true }),
    });

    const result = s.deserialize({ name: 'test' }) as Record<string, unknown>;
    expect(result).toEqual({ name: 'test', deserialized: true });
  });
});

// ---------------------------------------------------------------------------
// dateHook
// ---------------------------------------------------------------------------

describe('dateHook', () => {
  const s = new Serializr<{ createdAt: Date }>({
    fields: { createdAt: dateHook },
  });

  it('serializes a Date to ISO string', () => {
    const d = new Date('2026-04-23T19:35:00.000Z');
    const result = s.serialize({ createdAt: d });
    expect(result.createdAt).toBe('2026-04-23T19:35:00.000Z');
  });

  it('deserializes an ISO string back to a Date', () => {
    const result = s.deserialize({ createdAt: '2026-04-23T19:35:00.000Z' });
    expect(result.createdAt).toEqual(new Date('2026-04-23T19:35:00.000Z'));
  });

  it('deserializes a timestamp number to a Date', () => {
    const ts = new Date('2026-01-01').getTime();
    const result = s.deserialize({ createdAt: ts });
    expect(result.createdAt).toEqual(new Date(ts));
  });
});

// ---------------------------------------------------------------------------
// stripNullHook
// ---------------------------------------------------------------------------

describe('stripNullHook', () => {
  const s = new Serializr<{ name: string | null; age: number | undefined }>({
    fields: {
      name: stripNullHook,
      age: stripNullHook,
    },
  });

  it('converts null/undefined to undefined during serialize', () => {
    const result = s.serialize({ name: null, age: undefined });
    expect(result.name).toBeUndefined();
    expect(result.age).toBeUndefined();
  });
});

// ---------------------------------------------------------------------------
// toJSON / fromJSON convenience
// ---------------------------------------------------------------------------

describe('toJSON / fromJSON', () => {
  const s = new Serializr<{ createdAt: Date; password: string; name: string }>({
    fields: {
      createdAt: dateHook,
      password: hideHook,
    },
  });

  const original = { createdAt: new Date('2026-04-23T19:35:00.000Z'), password: 'secret', name: 'Marc' };

  it('toJSON produces a valid JSON string without hidden fields', () => {
    const json = s.toJSON(original);
    const parsed = JSON.parse(json);
    expect(parsed).toEqual({ createdAt: '2026-04-23T19:35:00.000Z', name: 'Marc' });
  });

  it('fromJSON round-trips correctly', () => {
    const json = s.toJSON(original);
    const restored = s.fromJSON(json);
    expect(restored.name).toBe('Marc');
    expect(restored.createdAt).toEqual(new Date('2026-04-23T19:35:00.000Z'));
  });
});

// ---------------------------------------------------------------------------
// withSerializable decorator
// ---------------------------------------------------------------------------

describe('withSerializable', () => {
  interface User {
    name: string;
    createdAt: Date;
    password: string;
  }

  @withSerializable<User>({
    fields: {
      createdAt: dateHook,
      password: hideHook,
    },
  })
  class UserEntity {
    name!: string;
    createdAt!: Date;
    password!: string;
  }

  // The decorator returns an anonymous class; TS can't infer the mixed-in
  // members, so we cast through unknown.
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const ExtendedUserEntity = UserEntity as any;

  it('toJSON omits hidden fields and serializes dates', () => {
    const u = new ExtendedUserEntity();
    u.name = 'Marc';
    u.createdAt = new Date('2026-04-23T19:35:00.000Z');
    u.password = 'hunter2';

    const json: Record<string, unknown> = u.toJSON();
    expect(json).toEqual({ name: 'Marc', createdAt: '2026-04-23T19:35:00.000Z' });
    expect(json).not.toHaveProperty('password');
  });

  it('static fromJSON creates an instance with deserialized data', () => {
    const u = ExtendedUserEntity.fromJSON({ name: 'Marc', createdAt: '2026-04-23T19:35:00.000Z' });
    expect(u.name).toBe('Marc');
    expect(u.createdAt).toEqual(new Date('2026-04-23T19:35:00.000Z'));
  });
});
