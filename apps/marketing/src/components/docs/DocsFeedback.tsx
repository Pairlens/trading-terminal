// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
import { useState } from 'react'
import { track } from '@/scripts/analytics-events'

const ASKED = {
  words: 'Did this help?',
  note: 'Every page is a file in the repository.',
}
const YES = { words: 'Glad it did.', note: 'See you in the terminal.' }
const NO = {
  words: 'Then it is our bug.',
  note: 'Tell us what was missing, or fix it yourself.',
}

export default function DocsFeedback({
  page,
  editUrl,
}: {
  page: string
  editUrl: string
}) {
  const [helped, setHelped] = useState<boolean>()
  const { words, note } = helped === undefined ? ASKED : helped ? YES : NO

  const answer = (helpful: boolean) => {
    setHelped(helpful)
    track('docs_feedback_given', { page, helpful })
  }

  return (
    <>
      <div className="docs-feedback">
        <h2 id="did-this-help">{words}</h2>
        {helped === undefined && (
          <div>
            <button
              type="button"
              className="docs-vote pds-green"
              onClick={() => answer(true)}
            >
              Yes
            </button>
            <button
              type="button"
              className="docs-vote pds-orange"
              onClick={() => answer(false)}
            >
              No
            </button>
          </div>
        )}
      </div>
      <p aria-live="polite">
        {note}{' '}
        <a href={editUrl} target="_blank" rel="noopener">
          Edit this page on GitHub
        </a>
      </p>
    </>
  )
}
