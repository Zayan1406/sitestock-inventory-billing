import { randomUUID } from 'node:crypto';
import { ConflictError } from '../lib/errors.js';
import type { BaseEntity, CreateEntityInput, CrudRepository, UpdateEntityInput } from './types.js';

/**
 * Generic in-memory repository implementing CrudRepository with cloned snapshots
 * so callers cannot mutate internal store memory by reference.
 *
 * Replaceable later with a PostgreSQL/Drizzle repository implementing the same interface.
 */
export class InMemoryCollection<T extends BaseEntity> implements CrudRepository<T> {
  private readonly records = new Map<string, T>();
  private readonly entityName: string;

  constructor(entityName: string) {
    this.entityName = entityName;
  }

  list(): T[] {
    return Array.from(this.records.values(), (item) => structuredClone(item));
  }

  findAll(predicate: (item: T) => boolean): T[] {
    const matches: T[] = [];
    for (const item of this.records.values()) {
      if (predicate(item)) {
        matches.push(structuredClone(item));
      }
    }
    return matches;
  }

  findOne(predicate: (item: T) => boolean): T | null {
    for (const item of this.records.values()) {
      if (predicate(item)) {
        return structuredClone(item);
      }
    }
    return null;
  }

  getById(id: string): T | null {
    const found = this.records.get(id);
    return found ? structuredClone(found) : null;
  }

  exists(id: string): boolean {
    return this.records.has(id);
  }

  count(): number {
    return this.records.size;
  }

  create(input: CreateEntityInput<T>): T {
    const id = input.id ?? randomUUID();
    if (this.records.has(id)) {
      throw new ConflictError('DUPLICATE_ID', `${this.entityName} with id "${id}" already exists`, {
        entity: this.entityName,
        id,
      });
    }

    const now = new Date().toISOString();
    const record = {
      ...structuredClone(input),
      id,
      createdAt: now,
      updatedAt: now,
    } as T;

    this.records.set(id, record);
    return structuredClone(record);
  }

  update(id: string, patch: UpdateEntityInput<T>): T | null {
    const existing = this.records.get(id);
    if (!existing) {
      return null;
    }

    const updated = {
      ...existing,
      ...structuredClone(patch),
      id: existing.id,
      createdAt: existing.createdAt,
      updatedAt: new Date().toISOString(),
    } as T;

    this.records.set(id, updated);
    return structuredClone(updated);
  }

  delete(id: string): boolean {
    return this.records.delete(id);
  }
}
