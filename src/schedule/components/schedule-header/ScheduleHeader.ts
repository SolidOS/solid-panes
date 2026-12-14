import { html } from 'lit'
import { customElement, property } from 'lit/decorators.js'
import { WebComponent } from 'solid-ui'

import 'solid-ui/components/button'
import '~icons/lucide/calendar-check-2'
import '~icons/lucide/eye'

import styles from './ScheduleHeader.styles.css'

@customElement('solid-panes-schedule-header')
export default class ScheduleHeader extends WebComponent {
  static styles = styles

  @property({ type: Boolean, attribute: 'preview-disabled', reflect: true })
  accessor previewDisabled = true

  @property({ reflect: true })
  accessor layout: 'desktop' | 'mobile' = 'desktop'

  private handlePreview = () => {
    this.dispatchEvent(new CustomEvent('solid-panes-schedule-preview', {
      bubbles: true,
      composed: true
    }))
  }

  render () {
    return html`
      <header>
        <div>
          <icon-lucide-calendar-check-2 aria-hidden="true"></icon-lucide-calendar-check-2>
          <h2>
            Schedule an Event
          </h2>
          <p>Set up event details, propose times, and invite participants.</p>
        </div>
        <solid-ui-button
          class="schedule-action-button"
          variant=${this.layout === 'mobile' ? 'ghost' : 'secondary'}
          type="button"
          aria-label="Preview poll"
          ?disabled=${this.previewDisabled}
          @click=${this.handlePreview}>
          ${this.layout === 'desktop'
            ? html`
              <icon-lucide-eye slot="left-icon" aria-hidden="true"></icon-lucide-eye>
              <span>Preview poll</span>
            `
            : html`<icon-lucide-eye slot="icon" aria-hidden="true"></icon-lucide-eye>`}
        </solid-ui-button>
      </header>
    `
  }
}
