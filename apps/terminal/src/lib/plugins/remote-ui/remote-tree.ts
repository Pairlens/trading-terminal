// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/**
 * The host's copy of a plugin panel's element tree, rebuilt from the Remote
 * DOM mutation records the sandbox sends.
 *
 * This is the receiving end of the security boundary for plugin UI, written
 * on purpose without Remote DOM's own receiver: the records come from code we
 * do not trust, so every one is parsed field by field here.
 *
 * - An element must be one of the names in `REMOTE_ELEMENTS`. Anything else
 *   (a `div`, a `script`, a name we have never heard of) faults the panel.
 * - Only props the schema lists are kept, and each value is rebuilt by
 *   `checkProp`. A value that fails its check is dropped, not trusted.
 *   Attributes and event listeners on the wire are ignored entirely.
 * - Structure is checked: ids are unique, parents exist and accept children,
 *   indexes are in range. A tree that would go deeper than `maxDepth` or
 *   larger than `maxNodes` faults the panel.
 *
 * Every change bumps `version` on the node and each ancestor, so the React
 * view can memoize a subtree on it and redraw only the path that changed.
 */
import {
  MUTATION_TYPE_INSERT_CHILD,
  MUTATION_TYPE_REMOVE_CHILD,
  MUTATION_TYPE_UPDATE_PROPERTY,
  MUTATION_TYPE_UPDATE_TEXT,
  NODE_TYPE_COMMENT,
  NODE_TYPE_ELEMENT,
  NODE_TYPE_TEXT,
  REMOTE_UI_LIMITS,
  ROOT_ID,
  UPDATE_PROPERTY_TYPE_PROPERTY,
  checkProp,
  elementSpec,
  isRemoteElementName,
} from '@pairlens/plugin-ui/schema'
import type { RemoteElementName } from '@pairlens/plugin-ui/schema'

export type RemoteElementNode = {
  kind: 'element'
  id: string
  name: RemoteElementName
  props: Record<string, unknown>
  children: Array<RemoteNode>
  parent: RemoteParent
  depth: number
  version: number
}

export type RemoteTextNode = {
  kind: 'text'
  id: string
  text: string
  parent: RemoteParent
  version: number
}

/** Kept only so child indexes line up with the sender's; never drawn. */
export type RemoteCommentNode = {
  kind: 'comment'
  id: string
  parent: RemoteParent
  version: number
}

export type RemoteNode = RemoteElementNode | RemoteTextNode | RemoteCommentNode

export type RemoteRootNode = {
  kind: 'root'
  id: typeof ROOT_ID
  children: Array<RemoteNode>
  depth: 0
  version: number
}

type RemoteParent = RemoteElementNode | RemoteRootNode

/** A record that breaks the contract. The session stops the panel. */
export class RemoteTreeError extends Error {
  constructor(message: string) {
    super(message)
    this.name = 'RemoteTreeError'
  }
}

const ID_PATTERN = /^[A-Za-z0-9_-]{1,64}$/

function isPlainRecord(value: unknown): value is Record<string, unknown> {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) {
    return false
  }
  const proto: unknown = Object.getPrototypeOf(value)
  return proto === Object.prototype || proto === null
}

function cutText(value: unknown): string {
  const text = typeof value === 'string' ? value : ''
  return text.length > REMOTE_UI_LIMITS.maxTextLength
    ? text.slice(0, REMOTE_UI_LIMITS.maxTextLength)
    : text
}

/** Walk a node and its subtree. */
function forEachNode(node: RemoteNode, visit: (n: RemoteNode) => void): void {
  visit(node)
  if (node.kind === 'element') {
    for (const child of node.children) forEachNode(child, visit)
  }
}

export class RemoteTree {
  readonly root: RemoteRootNode = {
    kind: 'root',
    id: ROOT_ID,
    children: [],
    depth: 0,
    version: 0,
  }

  private readonly nodes = new Map<string, RemoteNode>()
  private clock = 0

  /** Elements and text nodes currently in the tree. */
  get size(): number {
    return this.nodes.size
  }

  /**
   * Apply one batch of records. Throws `RemoteTreeError` on the first record
   * that breaks the contract; the caller treats that as fatal for the panel,
   * so a half-applied batch is never shown.
   */
  apply(records: unknown): void {
    if (!Array.isArray(records)) {
      throw new RemoteTreeError('expected an array of mutation records')
    }
    for (const record of records) this.applyRecord(record)
  }

  private applyRecord(record: unknown): void {
    if (!Array.isArray(record)) {
      throw new RemoteTreeError('a mutation record must be an array')
    }
    switch (record[0]) {
      case MUTATION_TYPE_INSERT_CHILD:
        return this.insert(record[1], record[2], record[3])
      case MUTATION_TYPE_REMOVE_CHILD:
        return this.remove(record[1], record[2])
      case MUTATION_TYPE_UPDATE_TEXT:
        return this.updateText(record[1], record[2])
      case MUTATION_TYPE_UPDATE_PROPERTY:
        return this.updateProperty(record[1], record[2], record[3], record[4])
      default:
        throw new RemoteTreeError(`unknown mutation type ${String(record[0])}`)
    }
  }

  // ── Records ───────────────────────────────────────────────────────

  private insert(parentId: unknown, raw: unknown, index: unknown): void {
    const parent = this.parentById(parentId)
    if (parent.kind === 'element' && !elementSpec(parent.name).children) {
      throw new RemoteTreeError(`<${parent.name}> does not take children`)
    }
    const at =
      index === undefined || index === null ? parent.children.length : index
    if (
      typeof at !== 'number' ||
      !Number.isInteger(at) ||
      at < 0 ||
      at > parent.children.length
    ) {
      throw new RemoteTreeError('insert index out of range')
    }
    const node = this.build(raw, parent)
    parent.children.splice(at, 0, node)
    this.touch(parent)
  }

  private remove(parentId: unknown, index: unknown): void {
    const parent = this.parentById(parentId)
    if (
      typeof index !== 'number' ||
      !Number.isInteger(index) ||
      index < 0 ||
      index >= parent.children.length
    ) {
      throw new RemoteTreeError('remove index out of range')
    }
    const [removed] = parent.children.splice(index, 1)
    if (removed) forEachNode(removed, (n) => this.nodes.delete(n.id))
    this.touch(parent)
  }

  private updateText(id: unknown, text: unknown): void {
    const node = typeof id === 'string' ? this.nodes.get(id) : undefined
    if (!node || node.kind === 'element') {
      throw new RemoteTreeError('text update for a node that is not text')
    }
    if (node.kind === 'comment') return
    node.text = cutText(text)
    this.touch(node)
  }

  private updateProperty(
    id: unknown,
    name: unknown,
    value: unknown,
    updateType: unknown,
  ): void {
    // Attributes and event listeners are not part of the contract: the
    // runtime never sends them, and a forged one is simply ignored.
    if (
      updateType !== undefined &&
      updateType !== UPDATE_PROPERTY_TYPE_PROPERTY
    ) {
      return
    }
    const node = typeof id === 'string' ? this.nodes.get(id) : undefined
    if (!node || node.kind !== 'element') {
      throw new RemoteTreeError(
        'property update for a node that is not an element',
      )
    }
    if (typeof name !== 'string') return
    const spec = elementSpec(node.name)
    if (!Object.prototype.hasOwnProperty.call(spec.props, name)) return
    const checked = checkProp(spec.props[name], value)
    const next = { ...node.props }
    if (checked.ok && checked.value !== undefined) next[name] = checked.value
    else delete next[name]
    node.props = next
    this.touch(node)
  }

  // ── Building nodes ────────────────────────────────────────────────

  private parentById(id: unknown): RemoteParent {
    if (id === ROOT_ID) return this.root
    const node = typeof id === 'string' ? this.nodes.get(id) : undefined
    if (!node || node.kind !== 'element') {
      throw new RemoteTreeError('parent is not an element in this panel')
    }
    return node
  }

  private claimId(raw: Record<string, unknown>): string {
    const id = raw['id']
    if (typeof id !== 'string' || !ID_PATTERN.test(id) || id === ROOT_ID) {
      throw new RemoteTreeError('node id is missing or malformed')
    }
    if (this.nodes.has(id)) {
      throw new RemoteTreeError(`node id ${id} is already in use`)
    }
    if (this.nodes.size >= REMOTE_UI_LIMITS.maxNodes) {
      throw new RemoteTreeError(
        `the panel drew more than ${REMOTE_UI_LIMITS.maxNodes} nodes`,
      )
    }
    return id
  }

  private build(raw: unknown, parent: RemoteParent): RemoteNode {
    if (!isPlainRecord(raw)) {
      throw new RemoteTreeError('a node must be a plain object')
    }
    const version = ++this.clock
    switch (raw['type']) {
      case NODE_TYPE_TEXT: {
        const id = this.claimId(raw)
        const node: RemoteTextNode = {
          kind: 'text',
          id,
          text: cutText(raw['data']),
          parent,
          version,
        }
        this.nodes.set(id, node)
        return node
      }
      case NODE_TYPE_COMMENT: {
        const id = this.claimId(raw)
        const node: RemoteCommentNode = { kind: 'comment', id, parent, version }
        this.nodes.set(id, node)
        return node
      }
      case NODE_TYPE_ELEMENT: {
        const name = raw['element']
        if (!isRemoteElementName(name)) {
          throw new RemoteTreeError(
            `<${typeof name === 'string' ? name.slice(0, 40) : '?'}> is not an element plugins can draw`,
          )
        }
        const depth = parent.depth + 1
        if (depth > REMOTE_UI_LIMITS.maxDepth) {
          throw new RemoteTreeError(
            `the panel nested deeper than ${REMOTE_UI_LIMITS.maxDepth} levels`,
          )
        }
        const id = this.claimId(raw)
        const spec = elementSpec(name)
        const props: Record<string, unknown> = {}
        const rawProps = raw['properties']
        if (isPlainRecord(rawProps)) {
          for (const key of Object.keys(spec.props)) {
            if (!Object.prototype.hasOwnProperty.call(rawProps, key)) continue
            const checked = checkProp(spec.props[key], rawProps[key])
            if (checked.ok && checked.value !== undefined) {
              props[key] = checked.value
            }
          }
        }
        const node: RemoteElementNode = {
          kind: 'element',
          id,
          name,
          props,
          children: [],
          parent,
          depth,
          version,
        }
        this.nodes.set(id, node)
        const rawChildren = raw['children']
        if (Array.isArray(rawChildren) && rawChildren.length > 0) {
          if (!spec.children) {
            throw new RemoteTreeError(`<${name}> does not take children`)
          }
          for (const child of rawChildren) {
            node.children.push(this.build(child, node))
          }
        }
        return node
      }
      default:
        throw new RemoteTreeError('unknown node type')
    }
  }

  /** Bump the version on a node and every ancestor up to the root. */
  private touch(node: RemoteNode | RemoteParent): void {
    const version = ++this.clock
    let current: RemoteNode | RemoteParent | null = node
    while (current) {
      current.version = version
      current = current.kind === 'root' ? null : current.parent
    }
  }
}
