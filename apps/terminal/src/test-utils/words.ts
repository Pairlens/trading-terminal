// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/**
 * Runs before every test file (`bunfig.toml`). In the app `getRouter` waits for
 * the words before anything is drawn. A test calls straight into the code that
 * uses them, so it waits here.
 */
import { languageReady } from '@/lib/i18n'

await languageReady
