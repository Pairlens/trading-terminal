// @pairlens/fast-financial-charts/react shim — the address the React components had before
// 3.0, for plugins that were built then. See src/lib/plugin-charts-2x.ts.
const C = window.__PAIRLENS_CHARTS_REACT_2X
if (!C)
  throw new Error(
    '@pairlens/fast-financial-charts/react: host not initialized. Ensure window.__PAIRLENS_CHARTS_REACT_2X is set before loading plugins.',
  )
export const {
  FastFinancialChart,
  FastFinancialChartCanvas,
  useFastChartController,
  useFastChartMcp,
  useFastChartTheme,
  useFastChartDrawings,
  DepthChart,
} = C
