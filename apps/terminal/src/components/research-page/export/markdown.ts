// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/** What a model wrote in markdown, as the paragraphs of a document. */
import remarkGfm from 'remark-gfm'
import remarkParse from 'remark-parse'
import { unified } from 'unified'
import type { PhrasingContent, RootContent } from 'mdast'

import type { DocPart, Words } from '@/lib/office/docx'

type Look = Omit<Words, 'text'>
/** A link to a page of the report becomes its number. Any other is only words. */
export type LinkTo = (url: string) => Words | undefined

function wordsOf(
  nodes: ReadonlyArray<PhrasingContent>,
  link: LinkTo,
  look: Look = {},
): Array<Words> {
  return nodes.flatMap((node): Array<Words> => {
    switch (node.type) {
      case 'text':
        return [{ ...look, text: node.value.replace(/\s*\n\s*/g, ' ') }]
      case 'inlineCode':
        return [{ ...look, text: node.value }]
      case 'break':
        return [{ text: '\n' }]
      case 'strong':
        return wordsOf(node.children, link, { ...look, bold: true })
      case 'emphasis':
        return wordsOf(node.children, link, { ...look, italic: true })
      case 'delete':
        return wordsOf(node.children, link, look)
      case 'link': {
        const known = link(node.url)
        return known ? [known] : wordsOf(node.children, link, look)
      }
      case 'linkReference':
        return wordsOf(node.children, link, look)
      // Nothing is loaded from the web, here as on the page.
      case 'image':
      case 'imageReference':
        return node.alt ? [{ ...look, text: node.alt }] : []
      default:
        return []
    }
  })
}

function partsOf(node: RootContent, link: LinkTo): Array<DocPart> {
  switch (node.type) {
    case 'heading':
      return [{ is: 'subheading', text: wordsOf(node.children, link) }]
    case 'paragraph':
      return [{ is: 'text', text: wordsOf(node.children, link) }]
    case 'blockquote':
      return node.children
        .flatMap((child) => partsOf(child, link))
        .map((part) => (part.is === 'text' ? { ...part, is: 'quote' } : part))
    case 'list':
      return node.children.flatMap((item, i) =>
        item.children
          .flatMap((child) => partsOf(child, link))
          .map((part, j): DocPart => {
            if (part.is !== 'text') return part
            // The numbers of a list are the model's, and stay as it wrote them.
            const number = `${(node.start ?? 1) + i}. `
            return j === 0 && node.ordered
              ? { is: 'text', text: [{ text: number }, ...wordsIn(part.text)] }
              : { ...part, is: j === 0 ? 'bullet' : 'text' }
          }),
      )
    case 'code':
      return [{ is: 'text', text: node.value }]
    case 'table': {
      const [head, ...rows] = node.children.map((row) =>
        row.children.map((cell) => wordsOf(cell.children, link)),
      )
      return [
        {
          is: 'table',
          head: head.map((cell) => cell.map(({ text }) => text).join('')),
          rows: rows.map((row) => row.map((text) => ({ text }))),
        },
      ]
    }
    default:
      return []
  }
}

const wordsIn = (line: string | ReadonlyArray<Words>): ReadonlyArray<Words> =>
  typeof line === 'string' ? [{ text: line }] : line

const reader = unified().use(remarkParse).use(remarkGfm)

export const markdownParts = (text: string, link: LinkTo): Array<DocPart> =>
  reader.parse(text).children.flatMap((node) => partsOf(node, link))
