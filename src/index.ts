import type { Plugin } from "unified";
import type { Node as UnistNode } from "unist";
import type { Test } from "unist-util-is";
import { convert } from "unist-util-is";
import { createSnapshot, updateRef } from "./snapshot.js";

export interface Node extends UnistNode {
  [key: string]: unknown;
}

export type LogTreeOptions = {
  depth?: number | null;
  enabled?: boolean;
  excludeKeys?: string[];
  indentation?: number;
  label?: string;
  ref?: object;
  preserveSubtree?: boolean;
  test?: Test;
};

const DEFAULT_SETTINGS: LogTreeOptions = {
  depth: null,
  enabled: true,
  excludeKeys: [],
  indentation: 2,
  label: undefined,
  ref: undefined,
  preserveSubtree: true,
  test: undefined,
};

/**
 * Debug utility plugin for unified processors.
 *
 * Logs the current abstract syntax tree (AST) (mdast, hast, esast, etc.)
 * with optional filtering and formatting controls.
 *
 * If `test` is provided, only matching nodes and their
 * parent chain are preserved in the output.
 *
 * The original tree is never mutated.
 */
export default function plugin(options?: LogTreeOptions): Plugin<[], Node> {
  return function attacher() {
    const settings = Object.assign({}, DEFAULT_SETTINGS, options);

    // early exit
    if (!settings.enabled) {
      return function transformer(tree: Node) {
        return tree;
      };
    }

    const excluded = new Set(settings.excludeKeys);
    const check = settings.test != null ? convert(settings.test) : undefined;

    return function transformer(tree: Node) {
      const output = createSnapshot(tree, excluded, check, settings.preserveSubtree !== false);

      if (settings.label) {
        console.log(`[unified-log-tree] ${settings.label}`);
      }

      if (settings.ref !== undefined) {
        updateRef(settings.ref, output);
      }

      console.dir(output, { depth: settings.depth });
    };
  };
}
