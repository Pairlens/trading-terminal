// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/**
 * A question about a report may read everything there is to read. So a new read
 * of the assistant is given to it, or left out for a reason that is written
 * down.
 */
import { expect, test } from 'bun:test'

import { buildReadingTools } from '../evidence'
import { NOT_FOR_QUESTIONS, QUESTION_READS } from '../question-reads'
import { world } from './pretend'

test('every read is for questions, or says why it is not', () => {
  const filed = [...QUESTION_READS, ...Object.keys(NOT_FOR_QUESTIONS)]
  expect(filed.sort()).toEqual(Object.keys(buildReadingTools(world())).sort())
})
