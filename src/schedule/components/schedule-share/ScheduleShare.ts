import { html, nothing, type PropertyValues } from 'lit'
import { customElement, property, state } from 'lit/decorators.js'
import { WebComponent } from 'solid-ui'

import 'solid-ui/components/button'
import 'solid-ui/components/dialog'
import 'solid-ui/components/dialog-content'
import 'solid-ui/components/dialog-footer'
import 'solid-ui/components/dialog-header'
import '~icons/lucide/copy'
import '~icons/lucide/link'
import '~icons/lucide/mail'
import '~icons/lucide/x'
import styles from './ScheduleShare.styles.css'

@customElement('solid-panes-schedule-share')
export default class ScheduleShare extends WebComponent {
  static styles = styles

  @property()
  accessor pollUrl = ''

  @property()
  accessor pollTitle = ''

  @property({ attribute: false })
  accessor recipients: string[] = []

  @property({ type: Boolean, reflect: true })
  accessor ready = false

  @property({ reflect: true })
  accessor layout: 'desktop' | 'mobile' = 'desktop'

  @state()
  private accessor status = ''

  @state()
  private accessor optionsOpen = false

  @state()
  private accessor showLinkFallback = false

  private get invitationText () {
    return `${this.pollTitle}\r\n\r\nWhen can you meet?\r\n\r\n${this.pollUrl}`
  }

  private get mailto () {
    const addresses = [...new Set(this.recipients.map(address => address.replace(/^mailto:/i, '').trim()))]
    if (!addresses.length || addresses.some(address => !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(address))) {
      return ''
    }
    const to = addresses.map(address => encodeURIComponent(address).replace(/%40/gi, '@')).join(',')
    return `mailto:${to}?subject=${encodeURIComponent(`${this.pollTitle} -- When can we meet?`)}&body=${encodeURIComponent(this.invitationText)}`
  }

  private async copy (text: string, label: string) {
    if (!this.ready) return
    try {
      if (!navigator.clipboard?.writeText) throw new Error('Clipboard unavailable')
      await navigator.clipboard.writeText(text)
      this.showLinkFallback = false
      this.status = `${label} copied.`
    } catch {
      this.showLinkFallback = label === 'Poll link'
      this.status = `Could not copy ${label.toLowerCase()}. Select and copy the text instead.`
    }
  }

  private openEmail () {
    if (this.mailto) window.location.href = this.mailto
  }

  private closeOptions () {
    const dialog = this.renderRoot.querySelector('solid-ui-dialog')?.shadowRoot?.querySelector('dialog')
    if (dialog?.open && typeof dialog.close === 'function') dialog.close()
    this.optionsOpen = false
    this.updateComplete.then(() => {
      this.renderRoot.querySelector('[data-share-options]')?.shadowRoot?.querySelector('button')?.focus()
    })
  }

  protected async updated (changed: PropertyValues) {
    if (changed.has('ready') && !this.ready && this.optionsOpen) this.closeOptions()
    if (changed.has('optionsOpen') && this.optionsOpen) {
      const dialog = this.renderRoot.querySelector<WebComponent>('solid-ui-dialog')
      await dialog?.updateComplete
      const nativeDialog = dialog?.shadowRoot?.querySelector('dialog')
      nativeDialog?.addEventListener('close', () => {
        if (this.optionsOpen) this.closeOptions()
      }, { once: true })
    }
  }

  render () {
    if (!this.ready) return html``

    return html`
      <section aria-label="Invite people to respond">
        ${this.layout === 'desktop'
          ? html`<div class="icon"><icon-lucide-link aria-hidden="true"></icon-lucide-link></div>`
          : nothing}
        <div class="content">
          <h3>Invite people to respond</h3>
          <p>Share this poll link.</p>
          ${this.showLinkFallback
            ? html`<input class="copy-fallback" aria-label="Poll link to copy" readonly .value=${this.pollUrl}>`
            : nothing}
          <p class="status" role="status">${this.status}</p>
        </div>
        <div class="actions">
          <solid-ui-button
            class="schedule-action-button"
            variant=${this.layout === 'mobile' ? 'ghost' : 'secondary'}
            type="button"
            aria-label="Copy link"
            ?disabled=${!this.ready}
            @click=${() => this.copy(this.pollUrl, 'Poll link')}>
            ${this.layout === 'desktop'
              ? html`
                <icon-lucide-copy slot="left-icon" aria-hidden="true"></icon-lucide-copy>
                <span>Copy link</span>
              `
              : html`<icon-lucide-copy slot="icon" aria-hidden="true"></icon-lucide-copy>`}
          </solid-ui-button>
          <solid-ui-button
            class="schedule-action-button"
            variant=${this.layout === 'mobile' ? 'ghost' : 'primary'}
            type="button"
            data-share-options
            aria-label="Email invitees"
            ?disabled=${!this.ready}
            @click=${() => { this.optionsOpen = true }}>
            ${this.layout === 'desktop'
              ? html`
                <icon-lucide-mail slot="left-icon" aria-hidden="true"></icon-lucide-mail>
                <span>Email invitees</span>
              `
              : html`<icon-lucide-mail slot="icon" aria-hidden="true"></icon-lucide-mail>`}
          </solid-ui-button>
        </div>
      </section>
      ${this.optionsOpen
? html`
        <solid-ui-dialog title="Share poll">
          <solid-ui-dialog-header slot="header">
            <h2>Share poll</h2>
            <solid-ui-button variant="ghost" type="button" aria-label="Close share options" @click=${this.closeOptions}>
              <span class="sr-only">Close share options</span>
              <icon-lucide-x slot="icon" aria-hidden="true"></icon-lucide-x>
            </solid-ui-button>
          </solid-ui-dialog-header>
          <solid-ui-dialog-content>
            <p>Share this link with your invitees. Opening your email app creates a draft; you still need to send it.</p>
            <p><strong>Event:</strong> ${this.pollTitle}</p>
            <p><strong>Recipients (visible in To):</strong> ${this.recipients.map(address => address.replace(/^mailto:/i, '')).join(', ')}</p>
            <p class="invitation-label" id="invitation-label">Invitation text</p>
            <pre id="invitation" class="invitation-text" role="textbox" aria-readonly="true" aria-label="Invitation text" tabindex="0">${this.invitationText}</pre>
            <p>Nothing opened? Check your browser's mail handler and default email app, or copy the invitation into your email or messaging app.</p>
            ${this.mailto
              ? nothing
              : html`<p>Enter valid invitee email addresses to open an email draft.</p>`}
            <p role="status">${this.status}</p>
          </solid-ui-dialog-content>
          <solid-ui-dialog-footer slot="footer">
            <solid-ui-button variant="secondary" type="button" @click=${() => this.copy(this.invitationText, 'Invitation text')}>
              <icon-lucide-copy slot="left-icon" aria-hidden="true"></icon-lucide-copy>
              ${this.layout === 'mobile' ? 'Copy invite' : 'Copy invitation text'}
            </solid-ui-button>
            ${this.mailto
              ? html`
                <solid-ui-button variant="primary" type="button" @click=${this.openEmail}>
                  <icon-lucide-mail slot="left-icon" aria-hidden="true"></icon-lucide-mail>
                  ${this.layout === 'mobile' ? 'Open email' : 'Open email app'}
                </solid-ui-button>
              `
              : nothing}
          </solid-ui-dialog-footer>
        </solid-ui-dialog>
      `
: nothing}
    `
  }
}
