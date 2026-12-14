import { html, nothing, type PropertyValues } from 'lit'
import { customElement, property } from 'lit/decorators.js'
import { guard } from 'lit/directives/guard.js'
import { sym, type NamedNode } from 'rdflib'
import { WebComponent, widgets } from 'solid-ui'

import 'solid-ui/components/button'
import '~icons/lucide/plus'
import '~icons/lucide/user-round-pen'
import styles from './ScheduleDetails.styles.css'

export type ScheduleDetailsForm = {
  subject: NamedNode
  definition: NamedNode
  document: NamedNode
  onError: (ok: boolean, message: string) => void
  onAllDayChange: (value: boolean) => Promise<void>
}

export type ScheduleAllDayChangeDetail = {
  value: boolean
}

export type ScheduleAllDaySaveCompleteDetail = ScheduleAllDayChangeDetail & {
  saved: boolean
}

@customElement('solid-panes-schedule-details')
export default class ScheduleDetails extends WebComponent {
  static styles = styles

  @property({ attribute: false })
  accessor form: ScheduleDetailsForm | undefined

  @property({ reflect: true })
  accessor layout: 'desktop' | 'mobile' = 'desktop'

  @property({ type: Boolean, attribute: 'all-day', reflect: true })
  accessor allDay = true

  @property({ attribute: false })
  accessor allDayLocked = false

  private authorsObserver?: MutationObserver
  @property({ state: true })
  private accessor savingAllDay = false

  connectedCallback () {
    super.connectedCallback()
    this.updateComplete.then(() => {
      if (this.isConnected) this.observeAuthors()
    })
  }

  disconnectedCallback () {
    this.authorsObserver?.disconnect()
    super.disconnectedCallback()
  }

  updated (changed: PropertyValues<this>) {
    if (changed.has('form')) this.observeAuthors()
  }

  private renderField (fragment: string, className: string) {
    return guard([this.form, fragment], () => {
      if (!this.form) return nothing
      const container = this.ownerDocument.createElement('div')
      container.className = className
      widgets.appendForm(
        this.ownerDocument,
        container,
        {},
        this.form.subject,
        sym(`${this.form.definition.doc().uri}#${fragment}`),
        this.form.document,
        this.form.onError
      )
      this.labelFormControls(container)
      if (fragment === 'eventComment') this.decorateCommentField(container)
      if (fragment === 'AllDayForm') this.decorateDurationField(container, 'days')
      if (fragment === 'NotAllDayForm') this.decorateDurationField(container, 'minutes')
      return container
    })
  }

  private labelFormControls (container: HTMLElement) {
    const label = container.querySelector<HTMLElement>('.formFieldName')
    if (!label) return
    const labelId = `schedule-${container.className.split(/\s+/)[0]}-label`
    label.id = label.id || labelId
    container.querySelectorAll<HTMLElement>('input, select, textarea').forEach(control => {
      if (!control.hasAttribute('aria-label') && !control.hasAttribute('aria-labelledby')) {
        control.setAttribute('aria-labelledby', label.id)
      }
    })
  }

  private decorateDurationField (container: HTMLElement, unit: 'days' | 'minutes') {
    const label = container.querySelector<HTMLElement>('.formFieldName')
    const value = container.querySelector<HTMLElement>('.formFieldValue')
    if (!label || !value) return
    label.textContent = `Duration in ${unit}`
    const unitLabel = this.ownerDocument.createElement('span')
    unitLabel.className = 'duration-unit'
    unitLabel.textContent = unit
    value.appendChild(unitLabel)
  }

  private decorateCommentField (container: HTMLElement) {
    const textarea = container.querySelector<HTMLTextAreaElement>('textarea')
    if (!textarea) {
      const observer = new MutationObserver(() => {
        if (this.applyCommentField(container)) observer.disconnect()
      })
      observer.observe(container, { childList: true, subtree: true })
      return
    }
    this.applyCommentField(container)
  }

  private applyCommentField (container: HTMLElement) {
    const textarea = container.querySelector<HTMLTextAreaElement>('textarea')
    if (!textarea || container.querySelector('.comment-count')) return Boolean(textarea)
    const maxLength = 1048
    textarea.placeholder = 'Add an agenda, preparation notes, or anything participants should know.'
    textarea.maxLength = maxLength
    const count = this.ownerDocument.createElement('span')
    count.className = 'comment-count'
    const updateCount = () => {
      count.textContent = `${textarea.value.length}/${maxLength}`
    }
    textarea.addEventListener('input', updateCount)
    updateCount()
    const value = container.querySelector('.formFieldValue')
    value?.parentElement?.insertBefore(count, value)
    if (!value) container.appendChild(count)
    return true
  }

  private labelAuthors = () => {
    this.renderRoot.querySelectorAll('.author-fields input').forEach((input, index) => {
      const label = index % 2 === 0 ? 'Author name' : 'Author email'
      input.setAttribute('aria-label', label)
      input.setAttribute('placeholder', label)
    })
  }

  private observeAuthors () {
    this.authorsObserver?.disconnect()
    const authors = this.renderRoot.querySelector<HTMLElement>('.author-fields')
    if (!authors) return
    this.labelAuthors()
    this.authorsObserver ??= new MutationObserver(() => {
      this.labelAuthors()
    })
    this.authorsObserver.observe(authors, { childList: true, subtree: true })
  }

  // Forward to Solid-UI's generated Add control because Multiple exposes no stable hook.
  private addAuthor = () => {
    this.renderRoot.querySelector<HTMLElement>(
      '.author-fields img[src*="noun_19460_green"]'
    )?.parentElement?.click()
  }

  private changeAllDay = async () => {
    const form = this.form
    if (!form || this.savingAllDay || this.allDayLocked) return
    const nextValue = !this.allDay
    const allowed = this.dispatchEvent(new CustomEvent<ScheduleAllDayChangeDetail>(
      'solid-panes-schedule-before-all-day-change',
      {
        bubbles: true,
        composed: true,
        cancelable: true,
        detail: { value: nextValue }
      }
    ))
    if (!allowed) return
    this.savingAllDay = true
    try {
      await form.onAllDayChange(nextValue)
      this.allDay = nextValue
      this.dispatchEvent(new CustomEvent<ScheduleAllDayChangeDetail>(
        'solid-panes-schedule-all-day-change',
        {
          bubbles: true,
          composed: true,
          detail: { value: nextValue }
        }
      ))
    } catch (error) {
      form.onError(false, error instanceof Error ? error.message : String(error))
    } finally {
      this.savingAllDay = false
      await this.updateComplete
      this.dispatchEvent(new CustomEvent<ScheduleAllDaySaveCompleteDetail>(
        'solid-panes-schedule-all-day-save-complete',
        {
          bubbles: true,
          composed: true,
          detail: { value: this.allDay, saved: this.allDay === nextValue }
        }
      ))
    }
  }

  render () {
    return html`
      <div class="event-basics">
        ${this.renderField('eventTitle', 'summary')}
        ${this.renderField('eventLocation', 'location')}
      </div>
      <div class="all-day">
        <div>
          <span class="formFieldName">All-day event</span>
          <p id="all-day-description">
            ${this.allDayLocked
              ? 'The all-day setting cannot be changed after the poll is published.'
              : this.allDay
              ? 'Proposals use dates only. Switching to timed sets times to midnight.'
              : 'Proposals include a date and time. Switching to all-day removes the times.'}
          </p>
        </div>
        <button
          class="schedule-pane__all-day-toggle"
          type="button"
          aria-label="All-day event"
          aria-describedby="all-day-description"
          aria-pressed=${this.allDay}
          aria-busy=${this.savingAllDay}
          ?disabled=${this.savingAllDay || this.allDayLocked}
          @click=${this.changeAllDay}>
          All Day
        </button>
      </div>
      ${this.renderField(this.allDay ? 'AllDayForm' : 'NotAllDayForm', 'duration')}
      ${this.renderField('eventComment', 'comment')}
      <section class="authors">
        <header>
          <h4>
            <icon-lucide-user-round-pen aria-hidden="true"></icon-lucide-user-round-pen>
            Event authors
          </h4>
          <solid-ui-button
            class="schedule-details__add-author"
            variant=${this.layout === 'mobile' ? 'ghost' : 'tertiary'}
            type="button"
            aria-label="Add more authors"
            @click=${this.addAuthor}>
            ${this.layout === 'mobile'
              ? html`<icon-lucide-plus slot="icon" aria-hidden="true"></icon-lucide-plus>`
              : html`
                <icon-lucide-plus slot="left-icon" aria-hidden="true"></icon-lucide-plus>
                Add more
              `}
          </solid-ui-button>
        </header>
        ${this.renderField('eventAuthor', 'author-fields')}
      </section>
    `
  }
}
