// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
import { Component } from 'react'
import { useTranslation } from 'react-i18next'

import type { ErrorInfo, ReactNode } from 'react'
import { PaneNotice, PaneNoticeButton } from '@/components/panes/pane-notice'

type Props = {
  paneType: string
  children: ReactNode
}

type State = {
  hasError: boolean
}

export class PaneErrorBoundary extends Component<Props, State> {
  state: State = { hasError: false }

  static getDerivedStateFromError(): State {
    return { hasError: true }
  }

  componentDidCatch(error: Error, info: ErrorInfo) {
    console.error(
      `[PaneErrorBoundary] ${this.props.paneType} crashed:`,
      error,
      info,
    )
  }

  render() {
    if (this.state.hasError) {
      return <ErrorContent onRetry={() => this.setState({ hasError: false })} />
    }

    return this.props.children
  }
}

function ErrorContent({ onRetry }: { onRetry: () => void }) {
  const { t } = useTranslation()
  return (
    <PaneNotice title={t('common.error')}>
      <PaneNoticeButton onClick={onRetry}>{t('common.retry')}</PaneNoticeButton>
    </PaneNotice>
  )
}
