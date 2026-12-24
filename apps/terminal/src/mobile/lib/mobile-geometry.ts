// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0

/**
 * The chart engine's time-axis gutter, in px.
 *
 * `MobileChart` pins it in the theme it hands the engine so this is a fact and
 * not an assumption: the engine maps price ↔ y against `mainHeight -
 * timeAxisHeight`, so anything drawing over the chart in price space (the
 * limit line) has to subtract it to know where the plot actually ends.
 */
export const CHART_TIME_AXIS_HEIGHT = 22
