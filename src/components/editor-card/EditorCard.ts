import { html } from 'lit'
import { customElement, property, query, state } from 'lit/decorators.js'
import { WebComponent, type CodeEditor } from 'solid-ui'
import 'solid-ui/components/button'
import 'solid-ui/components/error-state'
import styles from './EditorCard.styles.css'

let nextEditorErrorId = 0

@customElement('solid-panes-editor-card')
export default class EditorCard extends WebComponent {
  static styles = styles

  private _editor?: CodeEditor
  private _initializing = false
  private _lifecycle = 0

  @state()
  accessor _editorError = ''

  private readonly _editorErrorId = `solid-panes-editor-error-${++nextEditorErrorId}`

  @query('.editor')
  accessor _editorMount: HTMLDivElement | null = null

  @property()
  accessor contentType: string | undefined

  @property()
  accessor content: string | undefined

  @property()
  accessor accessibilityLabel: string | undefined

  @property()
  accessor accessibilityDescription: string | undefined

  getEditor () {
    return this._editor
  }

  setReadOnly (readOnly: boolean) {
    this._editor?.setReadOnly(readOnly)
  }

  private async _initializeEditor () {
    if (this._editor || this._initializing) return
    this._initializing = true
    const lifecycle = this._lifecycle
    this._editorError = ''
    const editorDiv = this._editorMount

    if (!editorDiv) {
      this._initializing = false
      return
    }

    try {
      const { CodeEditor } = await import('solid-ui')
      const editor = new CodeEditor()
      try {
        await editor.initialize(
          editorDiv,
          this.content ?? '',
          this.contentType ?? '',
          'dark',
          undefined,
          {
            label: this.accessibilityLabel,
            description: this.accessibilityDescription
          }
        )
      } catch (err) {
        throw new Error(`Error initializing code editor: ${err instanceof Error ? err.message : String(err)}`)
      }
      if (lifecycle !== this._lifecycle || !this.isConnected) {
        editor.destroy()
        return
      }
      this._editor = editor
      this._editor.setReadOnly(true)
    } catch (err) {
      if (lifecycle === this._lifecycle && this.isConnected) {
        this._editorError = `Unable to load the read-only editor: ${err instanceof Error ? err.message : String(err)}`
      }
    } finally {
      this._initializing = false
    }
  }

  private retryEditor = () => {
    this._initializeEditor()
  }

  private dismissEditorError = () => {
    this._editorError = ''
  }

  async firstUpdated () {
    await this._initializeEditor()
  }

  connectedCallback () {
    super.connectedCallback()
    this.requestUpdate()
  }

  updated (changed: Map<string, unknown>) {
    if ((changed.has('content') || changed.has('contentType')) && this._editor) {
      this._editor.destroy()
      this._editor = undefined
      this._initializeEditor()
    } else if (!this._editor && !this._initializing && !changed.has('_editorError')) {
      this._initializeEditor()
    }
  }

  disconnectedCallback () {
    this._lifecycle++
    super.disconnectedCallback()
    if (this._editor) {
      this._editor.destroy()
      this._editor = undefined
    }

    this._initializing = false
  }

  render () {
    return html`
      <section
        class="editor-card"
        role="region"
        aria-label=${this.accessibilityLabel ?? 'Read-only editor'}
        aria-describedby=${this._editorError ? this._editorErrorId : ''}
      >
        <div class="editor"></div>
        ${this._editorError
          ? html`
            <solid-ui-error-state
              id=${this._editorErrorId}
              title="Unable to load the read-only editor"
              .message=${this._editorError}
              @close=${this.dismissEditorError}
            >
              <solid-ui-button @click=${this.retryEditor}>Retry</solid-ui-button>
            </solid-ui-error-state>
          `
          : ''}
      </section>
    `
  }
}
