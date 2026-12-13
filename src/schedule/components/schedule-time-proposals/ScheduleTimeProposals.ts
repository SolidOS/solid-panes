import { html, nothing } from 'lit'
import { customElement, property } from 'lit/decorators.js'
import { guard } from 'lit/directives/guard.js'
import type { NamedNode } from 'rdflib'
import { WebComponent, widgets } from 'solid-ui'

import { annotateScheduleForm } from '../../annotateScheduleForm'

import '~icons/lucide/info'
import styles from './ScheduleTimeProposals.styles.css'

export type ScheduleTimeProposalsForm = {
  subject: NamedNode
  allDayDefinition: NamedNode
  notAllDayDefinition: NamedNode
  document: NamedNode
  onError: (ok: boolean, message: string) => void
}

@customElement('solid-panes-schedule-time-proposals')
export default class ScheduleTimeProposals extends WebComponent {
  static styles = styles

  @property({ attribute: false })
  accessor form: ScheduleTimeProposalsForm | undefined

  @property({ type: Boolean, attribute: 'all-day', reflect: true })
  accessor allDay = true

  private formObserver?: MutationObserver

  connectedCallback () {
    super.connectedCallback()
    const container = this.renderRoot.querySelector<HTMLElement>('.schedule-pane__time-proposals')
    if (container) this.observeForm(container)
  }

  disconnectedCallback () {
    this.formObserver?.disconnect()
    this.formObserver = undefined
    super.disconnectedCallback()
  }

  private observeForm (container: HTMLElement) {
    this.formObserver?.disconnect()
    this.formObserver = new MutationObserver(() => annotateScheduleForm(container))
    this.formObserver.observe(container, { childList: true, subtree: true })
    annotateScheduleForm(container)
  }

  activateAddControl () {
    this.renderRoot.querySelector<HTMLElement>(
      'img[src*="noun_19460_green"]'
    )?.parentElement?.click()
  }

  private renderForm () {
    return guard([this.form, this.allDay], () => {
      this.formObserver?.disconnect()
      if (!this.form) return nothing
      const container = this.ownerDocument.createElement('div')
      container.className = 'schedule-pane__time-proposals'
      const form = widgets.appendForm(
        this.ownerDocument,
        container,
        {},
        this.form.subject,
        this.allDay ? this.form.allDayDefinition : this.form.notAllDayDefinition,
        this.form.document,
        this.form.onError
      )
      form.classList.add('schedule-pane__time-proposals-form')
      this.observeForm(container)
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
    return html`
      <div class="schedule-pane__time-proposals-info">
        <icon-lucide-info aria-hidden="true"></icon-lucide-info>
        <span>${this.allDay
          ? 'Each option is a date and lasts 1 day.'
          : 'Each option is a date and time.'}</span>
      </div>
      <div class="schedule-pane__time-proposals-container">
        ${this.renderForm()}
      </div>
    `
  }
}
