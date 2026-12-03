# unified-log-tree

**A robust Next.js newsletter `Next.js Weekly` is sponsoring me** 💖
[![NextjsWeekly banner](./assets/next-js-weekly.png)](https://nextjsweekly.com/)

**An outstanding Git-based CMS `Outstatic` is also sponsoring me** 💖
[![Outstatic banner](./assets/outstatic-banner-dark.jpg)](https://outstatic.com/?utm_source=github&utm_medium=readme&utm_campaign=next-mdx-remote-client)

A warm thanks 🙌 to [@ErfanEbrahimnia](https://github.com/ErfanEbrahimnia), [@avitorio](https://github.com/avitorio), [@recepkyk](https://github.com/recepkyk), and [@LSeaburg](https://github.com/LSeaburg) for the [support](https://github.com/sponsors/ipikuka) 💖

---

[![npm version][badge-npm-version]][url-npm-package]
[![npm downloads][badge-npm-download]][url-npm-package]
[![publish to npm][badge-publish-to-npm]][url-publish-github-actions]
[![code-coverage][badge-codecov]][url-codecov]
[![type-coverage][badge-type-coverage]][url-github-package]
[![typescript][badge-typescript]][url-typescript]
[![license][badge-license]][url-license]

This package is a [**unified**][unified] ([**remark**][remark]) plugin **to log and optionally filter abstract syntax trees (ASTs) for debugging purposes.** It is a debugging plugin for the unified ecosystem that logs ASTs without mutating.

[**unified**][unified] is a project that transforms content with abstract syntax trees (ASTs) using the new parser [**micromark**][micromark]. [**remark**][remark] adds support for markdown to unified. [**mdast**][mdast] is the Markdown Abstract Syntax Tree (AST) which is a specification for representing markdown in a syntax tree. **[rehype][rehype]** is a tool that transforms HTML with plugins. **[hast][hast]** stands for HTML Abstract Syntax Tree (HAST) that rehype uses. **[recma][recma]** adds support for producing a javascript code by transforming **[esast][esast]** which stands for Ecma Script Abstract Syntax Tree (AST) that is used in production of compiled source for the **[MDX][MDX]**.

**It is a unified plugin working with remark, rehype or recma. It doesn't mutate the AST. It only inspects and logs abstract syntax trees (ASTs) for debugging.**

## When should I use this?

**`unified-log-tree`** is useful when you want to **inspect, debug, or snapshot syntax trees** during a unified processing pipeline.

It works with any unist-compatible syntax tree:

- mdast (remark)
- hast (rehype)
- esast (recma)
- any custom unist-based AST

This plugin:

- ✅ Logs the syntax tree to the console
- ✅ Optionally filters nodes using `test`
- ✅ Preserves parent chains when filtering
- ✅ Optionally preserves full subtrees
- ✅ Can hide `position` data
- ❌ Does **not** transform or mutate the original tree

It is purely a debugging utility.

## Installation

This package is ESM only.

In Node.js (version 16+), install with npm:

```bash
npm install unified-log-tree
```

or

```bash
yarn add unified-log-tree
```

## Usage

### ⚠️ Important: Factory Pattern Usage

This plugin follows a **factory pattern**.

Unlike typical unified plugins that are used like this:

```js
.use(plugin, options)
```

this plugin **must be used like this**:

```js
.use(plugin(options))
```

### Why?

The plugin is implemented as a factory so that it can be used multiple times in a single unified pipeline — for example, to log different stages (mdast, hast, etc.) independently.

Because of this structure, it returns a configured plugin instance immediately, which is why `.use(plugin(options))` is required.

### Basic usage (to log full tree)

```js
import { read } from "to-vfile";
import { unified } from "unified";
import remarkParse from "remark-parse";
import logTree from "unified-log-tree";

const processor = unified()
  .use(remarkParse)
  .use(logTree()); // ← factory call

const file = await read("example.md");
await processor.run(processor.parse(file), file);
```

Running this will print the full `mdast` to the console. Let's give the same eample with whole process.

```js
import { read } from "to-vfile";
import { unified } from "unified";
import remarkParse from "remark-parse";
import remarkStringify from "remark-stringify";
import logTree from "unified-log-tree";

const processor = unified()
  .use(remarkParse)
  .use(logTree()) // ← factory call
  .use(remarkStringify);

const file = await read("example.md");

await processor.process(file);
```

### With filtering

You can pass a `test` option (powered by **`unist-util-is`**) to log only specific nodes.

```js
.use(logTree({ test: "heading" }))
```

This will:

- Keep only `heading` nodes
- Preserve their parent chain
- Remove unrelated branches

### With label

```js
.use(logTree({ label: "Remark AST" }))
```

Console output:

```
[unified-log-tree] Remark AST
{ ...tree }
```

### In a full pipeline (remark → rehype)

```js
import { unified } from "unified";
import remarkParse from "remark-parse";
import remarkRehype from "remark-rehype";
import rehypeStringify from "rehype-stringify";
import logTree from "unified-log-tree";

await unified()
  .use(remarkParse)
  .use(logTree({ label: "MDAST" }))
  .use(remarkRehype)
  .use(logTree({ label: "HAST" }))
  .use(rehypeStringify)
  .process("# Hello");
```

This logs both the mdast and hast trees.

## Options

All options are optional. Explicit `undefined` values override the defaults: for example, `enabled: undefined` disables logging, `depth: undefined` is forwarded to `console.dir`, and `excludeKeys: undefined` means no exclusions. Only `preserveSubtree: false` disables subtree preservation.

```ts
type LogTreeOptions = {
  test?: Test;
  preserveSubtree?: boolean;
  excludeKeys?: string[];
  depth?: number | null;
  indentation?: number;
  label?: string;
  ref?: object;
  enabled?: boolean;
};
```

### `test`

Type: `Test` (from `unist-util-is`)  
Default: `undefined`

Filters the tree. Only matching nodes and their parent chain are kept.

Examples:

```js
test: "heading"
test: ["heading", "paragraph"]
test: (node) => node.type === "link"
```

If `test` is `undefined` or `null`, the full tree is logged (subject to `excludeKeys`). The predicate receives the node only; `index` and `parent` are not supplied. Predicates should not mutate the node.

### `preserveSubtree`

Type: `boolean`  
Default: `true`

Controls behavior when a node matches `test`.

- `true` → Keep the matched node and entire subtree.
- `false` → Recursively filter its children as well.

Example:

```js
.use(logTree({
  test: "heading",
  preserveSubtree: false
}))
```

```js
.use(logTree({
  test: { type: "CallExpression" },
  preserveSubtree: true
}))
```

### `excludeKeys`

Type: `string[]`  
Default: `[]` *empty array*

An array of property names to be recursively excluded before matching and logging. Excluded properties are not traversed, even when `preserveSubtree` is enabled. This is useful for reducing noise by hiding metadata like `position`, `loc`, or `range`. Use this to filter out unwanted node data during logging.

```js
.use(logTree({ excludeKeys: ["position"] }))
```

Strips `position` from the AST output. Output of the tree will not contain `position` data.

### `depth`

Type: `number | null`  
Default: `null`

Passed to `console.dir` as the `depth` option.

```js
.use(logTree({ depth: 4 }))
```

### `indentation`

Type: `number`  
Default: `2`

Controls JSON indentation size before printing.

This option is retained for compatibility; it currently has no effect on the `console.dir` output.

### `label`

Type: `string`  
Default: `undefined`

Adds a label before the logged tree.

```js
.use(logTree({ label: "Rehype AST" }))
```

### `ref`

Type: `object`  
Default: `undefined`

**An optional object reference that will be mutated to contain the resulting tree.** This is particularly useful in testing environments (like Vitest or Jest) where you need to perform assertions on the AST without relying on `console.log` captures.

> [!IMPORTANT]
> The plugin clears the own enumerable properties of the mutable reference and uses `Object.assign()` to update it without replacing its identity. Reusing the same reference yields a fresh snapshot. The reference and console snapshot are independent, except for function values.

```js
const treeRef = {};

const processor = unified()
  .use(remarkParse)
  .use(logTree({ ref: treeRef, excludeKeys: ["position"] }));

await processor.run(processor.parse("# Hello World"));

// treeRef now contains the processed MDAST
console.log(treeRef.type); // "root"
```

```js
const treeRef = {};

const processor = unified()
  .use(remarkParse)
  .use(logTree({ ref: treeRef, excludeKeys: ["position"] }));
  .use(remarkStringify);

await processor.process("# Hello World");

// treeRef now contains the processed MDAST
console.log(treeRef.type); // "root"
```

### `enabled`

Type: `boolean`  
Default: `true`

Allows turning the logger off without removing it from the pipeline.

```js
.use(logTree({ enabled: false }))
```

Useful in CI or production builds.

## Filtering Behavior

When `test` is provided:

- Matching nodes are kept.
- Parent nodes are preserved if any descendant matches.
- Non-matching branches are removed.
- The original AST is never mutated.

The root is always preserved. Empty child arrays remain arrays. Traversal follows enumerable properties, nested objects, arrays, and Map and Set entries, including embedded ASTs such as MDX `data.estree`. Non-node array entries (including holes, `null` and `undefined`) are retained but do not count as matches.

Node detection is structural: an object with a string `type` is a node candidate. There is no AST-specific allowlist. As a result, metadata with a string `type` (such as HAST `properties.type`) can also be treated as a node candidate during filtering. A fully preserved subtree retains such metadata unless excluded.

Map entries are treated as key/value pairs: if either side reaches a match, the other side is retained as context. Set members follow the same filtering rules as array elements.

## Syntax Tree

This plugin does **not** transform or mutate the syntax tree. It:

- Builds an independent snapshot, without JSON serialization
- Optionally prunes branches and excludes properties
- Logs the result and optionally copies it into `ref`
- Leaves the original AST untouched

The snapshot preserves primitive values (including BigInt, Symbol, undefined, NaN and Infinity), sparse arrays, Date, RegExp (including `lastIndex`), Map and Set. Circular and shared references are preserved within the same filtering context; a shared object can have separate copies in filtered and fully preserved subtrees. Custom class instances are copied into plain objects using their own enumerable properties, not their prototypes or private state. Functions are retained by reference and are not invoked by the logger.

## Types

This package is fully typed with TypeScript. The options type is exported as `LogTreeOptions`.

## Compatibility

This plugin supports unified version `11` (see the peer dependency) and unist-compatible syntax trees in a plugin chain of remark, rehype or recma.

## Security

This plugin does not generate HTML or manipulate output content. It inspects syntax trees and logs snapshots. A user-supplied `test` callback is executed and enumerable getters may be read during traversal. Only enable logging for data you are comfortable exposing to the console.

## My Plugins

I like to contribute the Unified / Remark / MDX ecosystem, so I recommend you to have a look my plugins.

### Support My Work ([become a sponsor](https://github.com/sponsors/ipikuka) 🚀)

If you find **`unified-log-tree`** or any of my projects is useful and helpful, please consider supporting my work. Your sponsorship means a lot to me and keeps these projects alive and updated! 💖

My sponsors are going to be featured at the very top of the page and proudly displayed on my [Sponsor Wall](https://github.com/sponsors/ipikuka).

Thank you for supporting open source! 🙌

### My Remark Plugins

- [`remark-flexible-code-titles`](https://www.npmjs.com/package/remark-flexible-code-titles)
  – Remark plugin to add titles or/and containers for the code blocks with customizable properties
- [`remark-flexible-containers`](https://www.npmjs.com/package/remark-flexible-containers)
  – Remark plugin to add custom containers with customizable properties in markdown
- [`remark-ins`](https://www.npmjs.com/package/remark-ins)
  – Remark plugin to add `ins` element in markdown
- [`remark-flexible-paragraphs`](https://www.npmjs.com/package/remark-flexible-paragraphs)
  – Remark plugin to add custom paragraphs with customizable properties in markdown
- [`remark-flexible-markers`](https://www.npmjs.com/package/remark-flexible-markers)
  – Remark plugin to add custom `mark` element with customizable properties in markdown
- [`remark-flexible-toc`](https://www.npmjs.com/package/remark-flexible-toc)
  – Remark plugin to expose the table of contents via `vfile.data` or via an option reference
- [`remark-mdx-remove-esm`](https://www.npmjs.com/package/remark-mdx-remove-esm)
  – Remark plugin to remove import and/or export statements (mdxjsEsm)
- [`remark-mdx-remove-expressions`](https://www.npmjs.com/package/remark-mdx-remove-expressions)
  – Remark plugin to remove MDX expressions within curlybraces {} in MDX content
- [`remark-underline-u`](https://www.npmjs.com/package/remark-underline-u)
  – Remark plugin to add `u` element in markdown

### My Rehype Plugins

- [`rehype-pre-language`](https://www.npmjs.com/package/rehype-pre-language)
  – Rehype plugin to add language information as a property to `pre` element
- [`rehype-highlight-code-lines`](https://www.npmjs.com/package/rehype-highlight-code-lines)
  – Rehype plugin to add line numbers to code blocks and allow highlighting of desired code lines
- [`rehype-code-meta`](https://www.npmjs.com/package/rehype-code-meta)
  – Rehype plugin to copy `code.data.meta` to `code.properties.metastring`
- [`rehype-image-toolkit`](https://www.npmjs.com/package/rehype-image-toolkit)
  – Rehype plugin to enhance Markdown image syntax `![]()` and Markdown/MDX media elements (`<img>`, `<audio>`, `<video>`) by auto-linking bracketed or parenthesized image URLs, wrapping them in `<figure>` with optional captions, unwrapping images/videos/audio from paragraph, parsing directives in title for styling and adding attributes, and dynamically converting images into `<video>` or `<audio>` elements based on file extension.

### My Recma Plugins

- [`recma-mdx-escape-missing-components`](https://www.npmjs.com/package/recma-mdx-escape-missing-components)
  – Recma plugin to set the default value `() => null` for the Components in MDX in case of missing or not provided so as not to throw an error
- [`recma-mdx-change-props`](https://www.npmjs.com/package/recma-mdx-change-props)
  – Recma plugin to change the `props` parameter into the `_props` in the `function _createMdxContent(props) {/* */}` in the compiled source in order to be able to use `{props.foo}` like expressions. It is useful for the `next-mdx-remote` or `next-mdx-remote-client` users in `nextjs` applications.
- [`recma-mdx-change-imports`](https://www.npmjs.com/package/recma-mdx-change-imports)
  – Recma plugin to convert import declarations for assets and media with relative links into variable declarations with string URLs, enabling direct asset URL resolution in compiled MDX.
- [`recma-mdx-import-media`](https://www.npmjs.com/package/recma-mdx-import-media)
  – Recma plugin to turn media relative paths into import declarations for both markdown and html syntax in MDX.
- [`recma-mdx-import-react`](https://www.npmjs.com/package/recma-mdx-import-react)
  – Recma plugin to ensure getting `React` instance from the arguments and to make the runtime props `{React, jsx, jsxs, jsxDev, Fragment}` is available in the dynamically imported components in the compiled source of MDX.
- [`recma-mdx-html-override`](https://www.npmjs.com/package/recma-mdx-html-override)
  – Recma plugin to allow selected raw HTML elements to be overridden via MDX components.
- [`recma-mdx-interpolate`](https://www.npmjs.com/package/recma-mdx-interpolate)
  – Recma plugin to enable interpolation of identifiers wrapped in curly braces within the `alt`, `src`, `href`, and `title` attributes of markdown link and image syntax in MDX.

### My Unist Utils and Unified Plugins

I also build low-level utilities and plugins for the Unified ecosystem that can be used across Remark, Rehype, Recma, and other unist-based abstract syntax trees (ASTs).

- [`unist-util-find-between`](https://www.npmjs.com/package/unist-util-find-between)
  – Unist utility to find the nodes between two nodes.
- [`unified-log-tree`](https://www.npmjs.com/package/unified-log-tree)
  – Unified plugin to log abstract syntax trees (ASTs) for debugging without mutating.

## License

[MIT License](./LICENSE) © ipikuka

[unified]: https://github.com/unifiedjs/unified
[micromark]: https://github.com/micromark/micromark
[remark]: https://github.com/remarkjs/remark
[mdast]: https://github.com/syntax-tree/mdast
[rehype]: https://github.com/rehypejs/rehype
[hast]: https://github.com/syntax-tree/hast
[recma]: https://mdxjs.com/docs/extending-mdx/#list-of-plugins
[esast]: https://github.com/syntax-tree/esast
[MDX]: https://mdxjs.com/

[badge-npm-version]: https://img.shields.io/npm/v/unified-log-tree
[badge-npm-download]:https://img.shields.io/npm/dt/unified-log-tree
[url-npm-package]: https://www.npmjs.com/package/unified-log-tree
[url-github-package]: https://github.com/ipikuka/unified-log-tree

[badge-license]: https://img.shields.io/github/license/ipikuka/unified-log-tree
[url-license]: https://github.com/ipikuka/unified-log-tree/blob/main/LICENSE

[badge-publish-to-npm]: https://github.com/ipikuka/unified-log-tree/actions/workflows/publish.yml/badge.svg
[url-publish-github-actions]: https://github.com/ipikuka/unified-log-tree/actions/workflows/publish.yml

[badge-typescript]: https://img.shields.io/npm/types/unified-log-tree
[url-typescript]: https://www.typescriptlang.org/

[badge-codecov]: https://codecov.io/gh/ipikuka/unified-log-tree/graph/badge.svg?token=bzXcCBzY4P
[url-codecov]: https://codecov.io/gh/ipikuka/unified-log-tree

[badge-type-coverage]: https://img.shields.io/badge/dynamic/json.svg?label=type-coverage&prefix=%E2%89%A5&suffix=%&query=$.typeCoverage.atLeast&uri=https%3A%2F%2Fraw.githubusercontent.com%2Fipikuka%2Funified-log-tree%2Fmaster%2Fpackage.json

