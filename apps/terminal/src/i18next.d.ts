// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/**
 * i18next type options for the terminal.
 *
 * Keys are plain strings here: the catalogs are loaded per language at run
 * time and never declared as typed `resources`, and many keys are built at
 * run time (`${templateBase(id)}.name`, registry labels, plugin text). With
 * no typed resources, i18next 27's default `strictInterpolationChecks` has
 * no variables to check; all it does is make the options argument of `t()`
 * required, so a `t` no longer fits where `(key, options?) => string` is
 * expected. Turning it off keeps the i18next 26 signatures. Placeholder
 * parity across locales is checked by `lib/__tests__/i18n-catalog.test.ts`.
 */
import 'i18next'

declare module 'i18next' {
  interface CustomTypeOptions {
    strictInterpolationChecks: false
  }
}
