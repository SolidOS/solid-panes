import { html } from 'lit'
import { customElement, property } from 'lit/decorators.js'
import { WebComponent } from 'solid-ui'

import 'solid-ui/components/button'
import '~icons/lucide/calendar-days'
import '~icons/lucide/plus'
import '~icons/lucide/square-dashed-text'
import '~icons/lucide/user-round-plus'

import styles from './ScheduleSection.styles.css'

@customElement('solid-panes-schedule-section')
export default class ScheduleSection extends WebComponent {
  static styles = styles

  @property({ type: Boolean, reflect: true })
  accessor active = false

  @property({ attribute: 'tab-id' })
  accessor tabId = ''

  @property({ reflect: true })
  accessor layout: 'desktop' | 'mobile' = 'desktop'

  connectedCallback () {
    super.connectedCallback()
    this.setAttribute('role', 'tabpanel')
    this.setAttribute('tabindex', '0')
  }

  @property()
  accessor title = ''

  @property()
  accessor description = ''

  @property()
  accessor icon = 'calendar-days'

  @property({ attribute: 'add-label' })
  accessor addLabel = ''

  @property({ attribute: 'add-aria-label' })
  accessor addAriaLabel = ''

  private renderIcon () {
    if (this.icon === 'square-dashed-text') {
      return html`<icon-lucide-square-dashed-text aria-hidden="true"></icon-lucide-square-dashed-text>`
    }
    return this.icon === 'user-round-plus'
      ? html`<icon-lucide-user-round-plus aria-hidden="true"></icon-lucide-user-round-plus>`
      : html`<icon-lucide-calendar-days aria-hidden="true"></icon-lucide-calendar-days>`
  }

  private handleAdd = () => {
    this.dispatchEvent(new CustomEvent('solid-panes-schedule-add', {
      bubbles: true,
      composed: true
    }))
  }

  updated () {
    this.toggleAttribute('hidden', !this.active)
    this.setAttribute('aria-label', this.title)
    if (this.tabId) this.setAttribute('aria-labelledby', this.tabId)
    else this.removeAttribute('aria-labelledby')
  }

  render () {
    return html`
      <section>
        <header>
          <div>
            ${this.renderIcon()}
            <h3>${this.title}</h3>
            <p>${this.description}</p>
          </div>
          ${this.addLabel
            ? html`
                <solid-ui-button
                  class="schedule-section__add-button"
                  variant=${this.layout === 'mobile' ? 'ghost' : 'tertiary'}
                  type="button"
                  aria-label=${this.addAriaLabel}
                  @click=${this.handleAdd}>
                  ${this.layout === 'mobile'
                    ? html`<icon-lucide-plus slot="icon" aria-hidden="true"></icon-lucide-plus>`
                    : html`
                      <icon-lucide-plus slot="left-icon" aria-hidden="true"></icon-lucide-plus>
                      ${this.addLabel}
                    `}
                </solid-ui-button>
              `
            : ''}
        </header>
        <div>
          <slot></slot>
        </div>
      </section>
    `
  }
}
