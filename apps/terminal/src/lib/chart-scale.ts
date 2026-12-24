// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/**
 * How a chart's price axis reads, for every chart that is not the main one.
 *
 * Left to itself the engine draws a rule beside the axis and prints 49598.50
 * where the main chart prints 49,598.50. Constants, because the chart takes a
 * new object for a new setting.
 */
import { formatChartPrice } from '@/lib/format-price'

export const CHART_PRICE_SCALE = { borderVisible: false }
export const CHART_LOCALIZATION = { priceFormatter: formatChartPrice }
