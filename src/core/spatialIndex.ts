/**
 * Worker-safe rbush spatial index wrapper using integer DBU bounding boxes.
 * Zero DOM or React dependencies.
 */

import RBush from 'rbush';
import type { Rect } from './geometry';

export interface SpatialEntry<T> {
  readonly minX: number;
  readonly minY: number;
  readonly maxX: number;
  readonly maxY: number;
  readonly item: T;
}

export class SpatialIndex<T> {
  private readonly tree = new RBush<SpatialEntry<T>>();

  get size(): number {
    return this.tree.all().length;
  }

  insert(rect: Rect, item: T): SpatialEntry<T> {
    const entry: SpatialEntry<T> = {
      minX: rect.x1,
      minY: rect.y1,
      maxX: rect.x2,
      maxY: rect.y2,
      item,
    };
    this.tree.insert(entry);
    return entry;
  }

  load(entries: ReadonlyArray<{ rect: Rect; item: T }>): void {
    const boxes: SpatialEntry<T>[] = entries.map(({ rect, item }) => ({
      minX: rect.x1,
      minY: rect.y1,
      maxX: rect.x2,
      maxY: rect.y2,
      item,
    }));
    this.tree.load(boxes);
  }

  remove(entry: SpatialEntry<T>): void {
    this.tree.remove(entry, (a, b) => a.item === b.item);
  }

  search(rect: Rect): T[] {
    const hits = this.tree.search({
      minX: rect.x1,
      minY: rect.y1,
      maxX: rect.x2,
      maxY: rect.y2,
    });
    return hits.map((h) => h.item);
  }

  searchEntries(rect: Rect): SpatialEntry<T>[] {
    return this.tree.search({
      minX: rect.x1,
      minY: rect.y1,
      maxX: rect.x2,
      maxY: rect.y2,
    });
  }

  all(): T[] {
    return this.tree.all().map((h) => h.item);
  }

  clear(): void {
    this.tree.clear();
  }
}
