import { html, nothing } from 'lit'
import { customElement, property } from 'lit/decorators.js'
import { guard } from 'lit/directives/guard.js'
import type { NamedNode } from 'rdflib'
import { WebComponent, widgets } from 'solid-ui'

import { annotateScheduleForm } from '../../annotateScheduleForm'

export type ScheduleTimeProposalsForm = {
  subject: NamedNode
  allDayDefinition: NamedNode
  notAllDayDefinition: NamedNode
  document: NamedNode
  onError: (ok: boolean, message: string) => void
}

@customElement('solid-panes-schedule-time-proposals')
export default class ScheduleTimeProposals extends WebComponent {
  @property({ attribute: false })
  accessor form: ScheduleTimeProposalsForm | undefined

  @property({ type: Boolean, attribute: 'all-day', reflect: true })
  accessor allDay = true

  // Keep the generated Solid-UI form in light DOM so schedule pane styles apply.
  createRenderRoot () {
    return this
  }

  activateAddControl () {
    this.querySelector<HTMLElement>(
      'img[src*="noun_19460_green"]'
    )?.parentElement?.click()
  }

  private renderForm () {
    return guard([this.form, this.allDay], () => {
      if (!this.form) return nothing
      const container = this.ownerDocument.createElement('div')
      widgets.appendForm(
        this.ownerDocument,
        container,
        {},
        this.form.subject,
        this.allDay ? this.form.allDayDefinition : this.form.notAllDayDefinition,
        this.form.document,
        this.form.onError
      )
      annotateScheduleForm(container)
      const generatedAdd = container.querySelector(
        'img[src*="noun_19460_green"]'
      )?.parentElement
      if (generatedAdd) {
        generatedAdd.classList.add('schedule-pane__section-generated-add')
        generatedAdd.setAttribute('aria-hidden', 'true')
      }
      return container
    })
  }

  render () {
    return html`${this.renderForm()}`
  }
}
