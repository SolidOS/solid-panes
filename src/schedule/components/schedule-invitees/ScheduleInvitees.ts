import { html, nothing } from 'lit'
import { customElement, property } from 'lit/decorators.js'
import { guard } from 'lit/directives/guard.js'
import type { NamedNode } from 'rdflib'
import { WebComponent, widgets } from 'solid-ui'

import { annotateScheduleForm } from '../../annotateScheduleForm'
import styles from './ScheduleInvitees.styles.css'

export type ScheduleInviteesForm = {
  subject: NamedNode
  definition: NamedNode
  document: NamedNode
  onError: (ok: boolean, message: string) => void
}

@customElement('solid-panes-schedule-invitees')
export default class ScheduleInvitees extends WebComponent {
  static styles = styles

  @property({ attribute: false })
  accessor form: ScheduleInviteesForm | undefined

  private formObserver?: MutationObserver

  connectedCallback () {
    super.connectedCallback()
    const container = this.renderRoot.querySelector<HTMLElement>('div')
    if (container) this.observeForm(container)
  }

  disconnectedCallback () {
    this.formObserver?.disconnect()
    this.formObserver = undefined
    super.disconnectedCallback()
  }

  activateAddControl () {
    this.renderRoot.querySelector<HTMLElement>(
      'img[src*="noun_19460_green"]'
    )?.parentElement?.click()
  }

  private observeForm (container: HTMLElement) {
    this.formObserver?.disconnect()
    this.formObserver = new MutationObserver(() => {
      annotateScheduleForm(container)
      container.querySelectorAll<HTMLInputElement>('input').forEach(input => {
        input.setAttribute('aria-label', 'Email')
      })
    })
    this.formObserver.observe(container, { childList: true, subtree: true })
  }

  private renderForm () {
    return guard([this.form], () => {
      if (!this.form) return nothing
      const container = this.ownerDocument.createElement('div')
      const form = widgets.appendForm(
        this.ownerDocument,
        container,
        {},
        this.form.subject,
        this.form.definition,
        this.form.document,
        this.form.onError
      )
      const label = this.ownerDocument.createElement('div')
      label.className = 'schedule-pane__invitees-label'
      label.textContent = 'Email'
      form.insertBefore(label, form.firstChild)
      annotateScheduleForm(container)
      container.querySelectorAll<HTMLInputElement>('input').forEach(input => {
        input.setAttribute('aria-label', 'Email')
      })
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
    return html`${this.renderForm()}`
  }
}
