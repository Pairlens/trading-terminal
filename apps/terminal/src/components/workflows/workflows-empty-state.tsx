// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/** The workflows page before the first plan. */
import { useTranslation } from 'react-i18next'

import { StarterEmptyState } from '../starter-empty-state'
import { AssistantAsk } from '../assistant/assistant-ask'
import { StepKinds } from '../builders/step-kinds'
import {
  WORKFLOW_TEMPLATES,
  applyWorkflowTemplate,
  workflowTemplateChips,
  workflowTemplateGraph,
} from './workflow-templates'
import { useWorkflowStore } from '@/stores/workflow-store'

export function WorkflowsEmptyState() {
  const { t } = useTranslation()
  const createWorkflow = useWorkflowStore((s) => s.createWorkflow)
  const selectWorkflow = useWorkflowStore((s) => s.selectWorkflow)
  const startEditing = useWorkflowStore((s) => s.startEditing)

  // Translated here so the catalog stays plain data. `pick` still hands over
  // the original, which writes its name in the user's language itself.
  const cards = WORKFLOW_TEMPLATES.map((template) => ({
    id: template.id,
    title: t(`workflows.templates.${template.id}.title`, {
      defaultValue: template.title,
    }),
    description: t(`workflows.templates.${template.id}.description`, {
      defaultValue: template.description,
    }),
    chips: workflowTemplateChips(t, template),
    picture: (
      <StepKinds
        scope="workflows"
        types={workflowTemplateGraph(template).steps.map((step) => step.type)}
      />
    ),
  }))

  const pick = (id: string) => {
    const template = WORKFLOW_TEMPLATES.find((one) => one.id === id)
    if (template) applyWorkflowTemplate(template)
  }

  const startBlank = () => {
    const id = createWorkflow(t('workflows.emptyState.untitledWorkflow'))
    selectWorkflow(id)
    startEditing(id)
  }

  return (
    <StarterEmptyState
      section="workflows"
      title={t('workflows.emptyState.title')}
      description={t('workflows.emptyState.description')}
      ask={<AssistantAsk surface="workflows" />}
      shelves={[
        { label: t('workflows.emptyState.shelf'), cards, onPick: pick },
      ]}
      actions={[
        { label: t('workflows.emptyState.blankLabel'), onClick: startBlank },
      ]}
      footnote={t('workflows.emptyState.footnote')}
    />
  )
}
