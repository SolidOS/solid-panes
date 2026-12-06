import { html } from 'lit'
import { customElement, property, query, state } from 'lit/decorators.js'
import { WebComponent, type CodeEditor } from 'solid-ui'
import 'solid-ui/components/button'
import 'solid-ui/components/error-state'
import styles from './EditorCard.styles.css'

@customElement('solid-panes-editor-card')
export default class EditorCard extends WebComponent {
  static styles = styles

  private _editor?: CodeEditor
  private _initializing = false

  @state()
  accessor _editorError = ''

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
    this._editorError = ''
    const editorDiv = this._editorMount

    if (!editorDiv) {
      this._initializing = false
      return
    }

    try {
      const { CodeEditor } = await import('solid-ui')
      this._editor = new CodeEditor()
      try {
        await this._editor.initialize(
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
      this._editor?.setReadOnly(true)
    } catch (err) {
      this._editorError = `Unable to load the read-only editor: ${err instanceof Error ? err.message : String(err)}`
    } finally {
      this._initializing = false
    }
  }

  private retryEditor = () => {
    void this._initializeEditor()
  }

  private dismissEditorError = () => {
    this._editorError = ''
  }

  async firstUpdated () {
    await this._initializeEditor()
  }

  disconnectedCallback () {
    super.disconnectedCallback()
    if (this._editor) {
      this._editor.destroy()
      this._editor = undefined
    }

    this._initializing = false
  }

  render () {
    return html`
      <section class="editor-card">
        <div class="editor"></div>
        ${this._editorError
          ? html`
            <solid-ui-error-state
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
