// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/**
 * A board that is only looked at.
 *
 * The Workspace Store shows what a workspace will look like with its real
 * panels in it. They read the market like any other, but nobody has opened
 * them: what they would remember is not a choice somebody made, a key that is
 * pressed is not meant for them, and the assistant should not take their chart
 * for the one on screen. The hooks that do those things ask here first.
 */
import { createContext, useContext } from 'react'

const BoardPicture = createContext(false)

export const BoardPictureProvider = BoardPicture.Provider

/** Whether this panel stands in a picture of a board and not on one. */
export const useInPicture = (): boolean => useContext(BoardPicture)
