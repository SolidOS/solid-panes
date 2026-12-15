import { html } from 'lit'
import { customElement, property } from 'lit/decorators.js'
import { WebComponent } from 'solid-ui'

import '~icons/lucide/calendar-days'
import '~icons/lucide/square-dashed-text'
import '~icons/lucide/user-round-plus'
import styles from './ScheduleNavbar.styles.css'

@customElement('solid-panes-schedule-navbar')
export default class ScheduleNavbar extends WebComponent {
  static styles = styles

  protected createRenderRoot () {
    return this
  }

  @property({ type: Array })
  accessor labels: string[] = []

  @property({ type: Number, attribute: 'active-index' })
  accessor activeIndex = 0

  @property({ reflect: true })
  accessor layout: 'desktop' | 'mobile' = 'desktop'

  private selectSlide (index: number) {
    this.activeIndex = index
    this.dispatchEvent(new CustomEvent('solid-panes-schedule-slide-change', {
      bubbles: true,
      composed: true,
      detail: { index }
    }))
  }

  private handleTabKeydown (event: KeyboardEvent, index: number) {
    if (!['ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(event.key)) return
    event.preventDefault()
    const lastIndex = this.labels.length - 1
    const nextIndex = event.key === 'Home'
      ? 0
      : event.key === 'End'
        ? lastIndex
        : (index + (event.key === 'ArrowLeft' ? -1 : 1) + this.labels.length) % this.labels.length
    this.selectSlide(nextIndex)
    const nextTab = this.renderRoot.querySelector<HTMLButtonElement>(
      `[data-index="${nextIndex}"]`
    )
    nextTab?.focus()
  }

  private renderIcon (index: number) {
    if (index === 1) return html`<icon-lucide-calendar-days aria-hidden="true"></icon-lucide-calendar-days>`
    if (index === 2) return html`<icon-lucide-user-round-plus aria-hidden="true"></icon-lucide-user-round-plus>`
    return html`<icon-lucide-square-dashed-text aria-hidden="true"></icon-lucide-square-dashed-text>`
  }

  render () {
    return html`
      <nav role="tablist" aria-label="Schedule sections">
        ${this.labels.map((label, index) => html`
          <button
            type="button"
            role="tab"
            id="schedule-navbar-tab-${index}"
            data-index=${index}
            aria-selected=${index === this.activeIndex}
            aria-controls="schedule-navbar-panel-${index}"
            tabindex=${index === this.activeIndex ? '0' : '-1'}
            aria-label=${label}
            @click=${() => this.selectSlide(index)}
            @keydown=${(event: KeyboardEvent) => this.handleTabKeydown(event, index)}>
            ${this.renderIcon(index)}
            <span class="schedule-navbar__label">${label}</span>
          </button>
        `)}
      </nav>
    `
  }
}
