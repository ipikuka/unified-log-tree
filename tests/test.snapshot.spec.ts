import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { unified } from "unified";
import plugin, { type LogTreeOptions, type Node } from "../src/index.js";

async function run(tree: Node, options?: LogTreeOptions) {
  return unified().use(plugin(options)).run(tree);
}

describe("unified-log-tree (snapshots)", () => {
  const dir = () => vi.mocked(console.dir);
  const output = () => dir().mock.calls.at(-1)?.[0];

  beforeEach(() => {
    vi.spyOn(console, "dir").mockImplementation(() => {});
    vi.spyOn(console, "log").mockImplementation(() => {});
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("preserves non-JSON values and custom class data without mutation", async () => {
    class Metadata {
      constructor(public title: string) {}
      method() {
        throw new Error("Must not run");
      }
    }
    const symbol = Symbol("value");
    const key = Symbol("key");
    const fn = vi.fn();
    const date = new Date("2026-01-01T00:00:00Z");
    const regex = /hello/gi;
    regex.lastIndex = 2;
    const shared = { title: "shared" };
    const data = {
      big: 123n,
      undef: undefined,
      nan: NaN,
      inf: Infinity,
      negInf: -Infinity,
      negZero: -0,
      symbol,
      [key]: shared,
      fn,
      date,
      regex,
      instance: new Metadata("title"),
      map: new Map([[shared, shared]]),
      set: new Set([shared]),
      shared,
      nil: null,
      boolean: false,
    };
    const tree = { type: "root", data };
    expect(await run(tree)).toBe(tree);
    const out = output().data;
    expect(out).not.toBe(data);
    expect(out.big).toBe(123n);
    expect(out).toHaveProperty("undef", undefined);
    expect(out.nan).toBeNaN();
    expect(out.inf).toBe(Infinity);
    expect(out.negInf).toBe(-Infinity);
    expect(Object.is(out.negZero, -0)).toBe(true);
    expect(out.symbol).toBe(symbol);
    expect(out[key]).toBe(out.shared);
    expect(out.fn).toBe(fn);
    expect(fn).not.toHaveBeenCalled();
    expect(out.date).toEqual(date);
    expect(out.date).not.toBe(date);
    expect(out.regex).toEqual(regex);
    expect(out.regex).not.toBe(regex);
    expect(out.regex.lastIndex).toBe(2);
    expect(out.instance).toEqual({ title: "title" });
    expect(Object.getPrototypeOf(out.instance)).toBe(Object.prototype);
    expect(out.map).not.toBe(data.map);
    expect(out.map.get(out.shared)).toBe(out.shared);
    expect(out.set).not.toBe(data.set);
    expect(out.set.has(out.shared)).toBe(true);
    expect(out.shared).not.toBe(shared);
    expect(out.nil).toBeNull();
    expect(out.boolean).toBe(false);
  });

  it("traverses embedded ESTree and preserves metadata and mixed sparse arrays", async () => {
    const elements: unknown[] = [{ type: "Literal", value: 1 }, null, undefined];
    elements.length = 4;
    elements.push("metadata", { type: 5, value: "not a node" }, { type: "Literal", value: 3 });
    const tree: Node = {
      type: "root",
      children: [
        {
          type: "mdxjsEsm",
          data: {
            note: "keep",
            estree: { type: "Program", body: [{ type: "ArrayExpression", elements }] },
          },
        },
        { type: "paragraph", children: [] },
      ],
    };
    await run(tree, { test: { type: "Literal", value: 3 }, preserveSubtree: false });
    const out = output();
    expect(out.children).toHaveLength(1);
    expect(out.children[0].data.note).toBe("keep");
    const items = out.children[0].data.estree.body[0].elements;
    expect(items).toHaveLength(6);
    expect(items[0]).toBeNull();
    expect(Object.hasOwn(items, 1)).toBe(true);
    expect(items[1]).toBeUndefined();
    expect(Object.hasOwn(items, 2)).toBe(false);
    expect(items[3]).toBe("metadata");
    expect(items[4]).toEqual({ type: 5, value: "not a node" });
    expect(items[5]).toEqual({ type: "Literal", value: 3 });
    expect(elements).toHaveLength(7);
  });

  it("keeps typed metadata inside a preserved subtree", async () => {
    const tree = {
      type: "root",
      children: [
        {
          type: "element",
          tagName: "input",
          properties: { type: "checkbox", checked: true },
          children: [],
        },
        { type: "element", tagName: "p", children: [] },
      ],
    };
    await run(tree, { test: { tagName: "input" } });
    expect(output().children).toEqual([tree.children[0]]);
  });

  it("excludes keys before matching and within preserved subtrees", async () => {
    const tree = {
      type: "root",
      children: [
        {
          type: "mdxjsEsm",
          data: { estree: { type: "Program", body: [{ type: "ImportDeclaration" }] } },
        },
        { type: "paragraph", children: [{ type: "text", value: "hi", secret: 1 }] },
      ],
    };
    const check = vi.fn((node: { type: string }) => node.type === "ImportDeclaration");
    await run(tree, { test: check, excludeKeys: ["estree"] });
    expect(output().children).toEqual([]);
    expect(check.mock.calls.map(([node]) => node.type)).not.toContain("ImportDeclaration");
    dir().mockClear();
    await run(tree, { test: "paragraph", excludeKeys: ["secret"] });
    expect(output().children).toEqual([
      { type: "paragraph", children: [{ type: "text", value: "hi" }] },
    ]);
  });

  it("filters map entries and sets and retains associated map keys and values", async () => {
    const hit = { type: "hit", secret: true };
    const miss = { type: "miss" };
    const tree: Node = {
      type: "root",
      children: [
        {
          type: "container",
          map: new Map<unknown, unknown>([
            ["drop", miss],
            ["keep", hit],
            [miss, hit],
            [hit, miss],
            ["meta", 1],
          ]),
          set: new Set([hit, miss, null]),
        },
      ],
    };
    await run(tree, { test: "hit", excludeKeys: ["secret"], preserveSubtree: false });
    const { map, set } = output().children[0];
    expect(map.size).toBe(4);
    expect(map.has("drop")).toBe(false);
    expect(map.get("keep")).toEqual({ type: "hit" });
    expect(map.get("meta")).toBe(1);
    expect([...map.keys()]).toContainEqual(miss);
    expect([...map.values()]).toContainEqual(miss);
    expect([...set]).toEqual([{ type: "hit" }, null]);
    expect(map.get("keep")).toBe([...set][0]);
  });

  it("preserves cycles and shared references independently in output, ref and source", async () => {
    const shared: Node = { type: "shared" };
    const tree: Node = { type: "root", first: shared, second: shared };
    shared.root = tree;
    shared.self = shared;
    const ref: Record<string, unknown> = { stale: true };
    await run(tree, { ref });
    const out = output();
    expect(out.first).toBe(out.second);
    expect(out.first.root).toBe(out);
    expect(out.first.self).toBe(out.first);
    expect(ref.first).toBe(ref.second);
    expect(ref.first).toHaveProperty("root", ref);
    expect(ref.first).not.toBe(out.first);
    expect(out.first).not.toBe(shared);
    expect(ref).not.toHaveProperty("stale");
    expect(shared.root).toBe(tree);
    await run({ type: "root", children: [] }, { ref });
    expect(ref).toEqual({ type: "root", children: [] });
    expect(out.first.root).toBe(out);
  });

  it("propagates matches around cycles regardless of discovery order", async () => {
    const a: Node = { type: "a" };
    const b: Node = { type: "b", next: a };
    a.next = b;
    a.target = { type: "hit" };
    const miss: Node = { type: "miss" };
    miss.self = miss;
    await run(
      { type: "root", children: [a, b, miss] },
      { test: "hit", preserveSubtree: false },
    );
    const [first, second] = output().children;
    expect(output().children).toHaveLength(2);
    expect(first.next).toBe(second);
    expect(second.next).toBe(first);
    expect(first.target).toEqual({ type: "hit" });
  });

  it("uses separate copies for full and filtered contexts of a shared object", async () => {
    const shared = { type: "branch", children: [{ type: "hit" }, { type: "miss" }] };
    const root = { type: "root", children: [{ type: "hit", child: shared }, shared] };
    await run(root, { test: "hit" });
    const [first, second] = output().children;
    expect(first.child.children).toHaveLength(2);
    expect(second.children).toEqual([{ type: "hit" }]);
    expect(first.child).not.toBe(second);
  });

  it("honors explicit undefined options, false, zero, and null", async () => {
    const tree = {
      type: "root",
      children: [{ type: "paragraph", children: [{ type: "text", value: "x" }] }],
    };
    const ref = { stale: true };
    await run(tree, { enabled: undefined, ref });
    expect(dir()).not.toHaveBeenCalled();
    expect(ref).toEqual({ stale: true });
    await run(tree, {
      excludeKeys: undefined,
      depth: undefined,
      preserveSubtree: undefined,
      test: "paragraph",
    });
    expect(dir()).toHaveBeenLastCalledWith(tree, { depth: undefined });
    await run(tree, { depth: 0, preserveSubtree: false, test: "paragraph" });
    expect(dir()).toHaveBeenLastCalledWith(
      { type: "root", children: [{ type: "paragraph", children: [] }] },
      { depth: 0 },
    );
    await run(tree, { depth: null });
    expect(dir()).toHaveBeenLastCalledWith(tree, { depth: null });
  });

  it("preserves own __proto__ fields without changing prototypes", async () => {
    const tree = { type: "root", ["__proto__"]: { value: "metadata" } };
    const ref = {};
    await run(tree, { ref });
    expect(Object.getPrototypeOf(output())).toBe(Object.prototype);
    expect(Object.getPrototypeOf(ref)).toBe(Object.prototype);
    expect(Object.hasOwn(ref, "__proto__")).toBe(true);
    expect(ref).toEqual(tree);
  });

  it("supports sparse arrays and custom array properties even without filtering", async () => {
    const array: unknown[] = [];
    array.length = 3;
    array[1] = undefined;
    Object.assign(array, { note: "array metadata" });
    await run({ type: "root", array }, { excludeKeys: ["note"] });
    expect(output().array).toHaveLength(3);
    expect(Object.hasOwn(output().array, 0)).toBe(false);
    expect(Object.hasOwn(output().array, 1)).toBe(true);
    expect(Object.hasOwn(output().array, 2)).toBe(false);
    expect(output().array).not.toHaveProperty("note");
  });

  it("preserves a matched root and filters its children only when requested", async () => {
    const tree = { type: "root", children: [{ type: "text", value: "hello" }] };
    const check = vi.fn((node: { type: string }, index?: number, parent?: object) => {
      expect(index).toBeUndefined();
      expect(parent).toBeUndefined();
      return node.type === "root";
    });
    await run(tree, { test: check });
    expect(output()).toEqual(tree);
    expect(check).toHaveBeenCalledTimes(1);
    await run(tree, { test: "root", preserveSubtree: false });
    expect(output()).toEqual({ type: "root", children: [] });
  });

  it("preserves custom array keys and excludes only explicitly named properties", async () => {
    const symbol = Symbol("array metadata");
    const array = Object.assign([{ type: "hit" }, { type: "miss" }], {
      note: "keep",
      [symbol]: { count: 2 },
    });
    const tree = { type: "root", array };
    await run(tree, { test: "hit", excludeKeys: ["1"] });
    const copy = output().array;
    expect(copy).toHaveLength(1);
    expect(copy[0]).toEqual({ type: "hit" });
    expect(copy.note).toBe("keep");
    expect(copy[symbol]).toEqual({ count: 2 });
    expect(copy[symbol]).not.toBe(array[symbol]);
  });

  it("keeps independent snapshots at multiple stages of a unified pipeline", async () => {
    const first = {};
    const second = {};
    const tree: Node = { type: "root", children: [] };
    const result = await unified()
      .use(plugin({ ref: first, label: "before" }))
      .use(() => (node: Node) => {
        node.children = [{ type: "text", value: "added" }];
      })
      .use(plugin({ ref: second, label: "after" }))
      .run(tree);
    expect(result).toBe(tree);
    expect(first).toEqual({ type: "root", children: [] });
    expect(second).toEqual(tree);
    expect(dir().mock.calls[0][0]).toEqual(first);
    expect(dir().mock.calls[1][0]).toEqual(second);
  });

  it("ignores invalid ref values without interrupting logging", async () => {
    const tree: Node = {
      type: "root",
      children: [],
    };

    // @ts-expect-error -- intentionally invalid JavaScript option
    expect(await run(tree, { ref: null })).toBe(tree);

    expect(output()).toEqual(tree);
    expect(dir()).toHaveBeenCalledTimes(1);
  });
});
