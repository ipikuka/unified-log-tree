import type { Node } from "./index.js";

type RecordValue = Record<PropertyKey, unknown>;
type Predicate = (node: Node) => boolean;

function isObject(value: unknown): value is RecordValue {
  return value !== null && typeof value === "object";
}

function isNode(value: unknown): value is Node {
  return isObject(value) && typeof value.type === "string";
}

function isArray(value: unknown): value is unknown[] {
  return Array.isArray(value);
}

function isMap(value: unknown): value is Map<unknown, unknown> {
  return value instanceof Map;
}

function isSet(value: unknown): value is Set<unknown> {
  return value instanceof Set;
}

function enumerableKeys(value: object): PropertyKey[] {
  return [
    ...Object.keys(value),
    ...Object.getOwnPropertySymbols(value).filter((key) =>
      Object.prototype.propertyIsEnumerable.call(value, key),
    ),
  ];
}

function isExcluded(key: PropertyKey, excluded: ReadonlySet<string>): boolean {
  return typeof key === "string" && excluded.has(key);
}

function isArrayIndex(key: PropertyKey, length: number): boolean {
  if (typeof key !== "string") return false;
  const index = Number(key);
  return Number.isInteger(index) && index >= 0 && index < length && String(index) === key;
}

// Define own properties rather than assigning through inherited setters (e.g. __proto__).
function put(target: object, key: PropertyKey, value: unknown): void {
  Object.defineProperty(target, key, {
    value,
    writable: true,
    configurable: true,
    enumerable: true,
  });
}

interface MatchInfo {
  matched: boolean;
  reachable: boolean;
  parents: MatchInfo[];
}

/** Find ancestors of matching nodes, including those reachable through ordinary objects.
 * Reverse edges make reachability independent of traversal order even in cyclic graphs.
 */
function findMatches(
  root: Node,
  check: Predicate,
  preserveSubtree: boolean,
  excluded: ReadonlySet<string>,
): WeakMap<object, MatchInfo> {
  const records = new WeakMap<object, MatchInfo>();
  const matches: MatchInfo[] = [];

  function visit(value: unknown, parent?: MatchInfo): void {
    if (!isObject(value)) return;

    const existing = records.get(value);
    if (existing) {
      /* v8 ignore next -- @preserve */
      if (parent) existing.parents.push(parent);
      return;
    }

    const matched = isNode(value) && check(value);
    const info: MatchInfo = {
      matched,
      reachable: matched,
      parents: parent ? [parent] : [],
    };
    records.set(value, info);

    if (matched) {
      matches.push(info);
      if (preserveSubtree) return;
    }

    if (isMap(value)) {
      for (const [key, item] of value) {
        visit(key, info);
        visit(item, info);
      }
    } else if (isSet(value)) {
      for (const item of value) visit(item, info);
    }

    for (const key of enumerableKeys(value)) {
      if (!isExcluded(key, excluded)) visit(value[key], info);
    }
  }

  visit(root);

  // A work list propagates matches once per ancestor, not once per path.
  for (let index = 0; index < matches.length; index++) {
    for (const parent of matches[index].parents) {
      if (!parent.reachable) {
        parent.reachable = true;
        matches.push(parent);
      }
    }
  }

  return records;
}

/** Clone and prune in one projection. Separate caches reflect the two filtering contexts. */
function project(
  root: Node | RecordValue,
  excluded: ReadonlySet<string>,
  records?: WeakMap<object, MatchInfo>,
  preserveSubtree = true,
  ref?: RecordValue,
): RecordValue {
  const fullCopies = new WeakMap<object, object>();
  const filteredCopies = new WeakMap<object, object>();

  function reachable(value: unknown): boolean {
    return isObject(value) && records?.get(value)?.reachable === true;
  }

  function keep(value: unknown, full: boolean): boolean {
    return full || !isNode(value) || reachable(value);
  }

  function copyProperties(source: RecordValue, target: object, full: boolean): void {
    for (const key of enumerableKeys(source)) {
      if (isExcluded(key, excluded)) continue;
      if (isArray(source) && isArrayIndex(key, source.length)) continue;
      const item = source[key];
      if (keep(item, full)) put(target, key, clone(item, full));
    }
  }

  function clone(value: unknown, full: boolean): unknown {
    // Functions and primitive values, including bigint and symbol, are retained as-is.
    if (!isObject(value)) return value;

    const info = records?.get(value);
    const useFull = full || (preserveSubtree && info?.matched === true);
    const cache = useFull ? fullCopies : filteredCopies;
    const existing = cache.get(value);
    if (existing) return existing;

    let target: object;

    if (isArray(value)) {
      const array: unknown[] = [];
      target = array;
      cache.set(value, target);

      // Enumerate indices rather than iterating the length of a sparse array.
      let cursor = 0;
      for (const key of Object.keys(value)) {
        if (!isArrayIndex(key, value.length)) continue;
        const index = Number(key);
        array.length += index - cursor;
        cursor = index + 1;
        const item = value[index];
        if (!excluded.has(key) && keep(item, useFull)) array.push(clone(item, useFull));
      }
      array.length += value.length - cursor;
    } else if (isMap(value)) {
      const map = new Map<unknown, unknown>();
      target = map;
      cache.set(value, target);
      for (const [key, item] of value) {
        // A map entry is a pair: keep the other side as context when one side matches.
        const keyMatch = reachable(key);
        const itemMatch = reachable(item);
        if (useFull || keyMatch || itemMatch || (keep(key, false) && keep(item, false))) {
          map.set(
            clone(key, useFull || (itemMatch && !keep(key, false))),
            clone(item, useFull || (keyMatch && !keep(item, false))),
          );
        }
      }
    } else if (isSet(value)) {
      const set = new Set<unknown>();
      target = set;
      cache.set(value, target);
      for (const item of value) {
        if (keep(item, useFull)) set.add(clone(item, useFull));
      }
    } else {
      if (value instanceof Date) {
        target = new Date(value.getTime());
      } else if (value instanceof RegExp) {
        const regex = new RegExp(value.source, value.flags);
        regex.lastIndex = value.lastIndex;
        target = regex;
      } else {
        target = {};
      }
      cache.set(value, target);
    }

    copyProperties(value, target, useFull);
    return target;
  }

  // Root always survives, even when no node matches. For ref copies, back-edges
  // must refer to the actual caller-owned object, not a temporary root object.
  const output: RecordValue = {};
  const full = !records || (preserveSubtree && records.get(root)?.matched === true);
  const cache = full ? fullCopies : filteredCopies;
  cache.set(root, ref ?? output);
  /* v8 ignore next -- @preserve */
  if (isObject(root)) copyProperties(root, output, full);
  return output;
}

export function createSnapshot(
  tree: Node,
  excluded: ReadonlySet<string>,
  check: Predicate | undefined,
  preserveSubtree: boolean,
): RecordValue {
  const matches = check ? findMatches(tree, check, preserveSubtree, excluded) : undefined;
  return project(tree, excluded, matches, preserveSubtree);
}

const NO_EXCLUSIONS = new Set<string>();

export function updateRef(ref: object, output: RecordValue): void {
  // Preserve the public ref identity. It is expected to be a mutable object.
  if (!isObject(ref)) return;
  const copy = project(output, NO_EXCLUSIONS, undefined, true, ref);
  for (const key of enumerableKeys(ref)) delete ref[key];

  // Object.assign normally invokes the inherited __proto__ setter.
  if (Object.prototype.hasOwnProperty.call(copy, "__proto__")) {
    put(ref, "__proto__", undefined);
  }
  Object.assign(ref, copy);
}
