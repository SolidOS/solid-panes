export function annotateScheduleForm (
  container: HTMLElement,
  includePrimaryFields = false
): void {
  container.querySelectorAll('input, select, textarea').forEach(control => {
    control.classList.add('schedule-pane__form-control')
    if (control.tagName.toLowerCase() === 'textarea') {
      control.classList.add('schedule-pane__form-control--textarea')
    }
  })

  container.querySelectorAll('div[style*="border: 0.05em solid"]').forEach(panel => {
    panel.classList.add('schedule-pane__panel')
  })

  container.querySelectorAll('h3').forEach(heading => {
    heading.classList.add('schedule-pane__form-heading')
    if ((heading.textContent || '').trim().toLowerCase() === 'time proposals') {
      heading.classList.add('schedule-pane__form-heading--time-proposals')
      heading.closest('.schedule-pane__panel')?.classList.add(
        'schedule-pane__panel--time-proposals'
      )
    }
  })

  container.querySelectorAll<HTMLInputElement>('input[type="date"], input[type="datetime-local"]')
    .forEach(input => {
      const field = input.closest('.formFieldValue')?.parentElement
      const label = field?.querySelector<HTMLElement>('.formFieldName')?.textContent?.trim()
      if (label) input.setAttribute('aria-label', label)
      field?.classList.add(
        'schedule-pane__time-proposal'
      )
    })

  if (!includePrimaryFields) return

  container.querySelectorAll('.formFieldName').forEach(labelElement => {
    const row = labelElement.parentElement
    const labelText = (labelElement.textContent || '').trim().toLowerCase()
    if (labelText === 'summary' || labelText === 'location') {
      row?.classList.add('schedule-pane__field-row--compact')
    }
    if (labelText === 'comment') {
      row?.classList.add('schedule-pane__field-row--comment')
    }
  })

  const commentValueCell = container.querySelector('textarea')?.parentElement?.parentElement
  commentValueCell?.parentElement?.classList.add('schedule-pane__field-row--comment')
  commentValueCell?.classList.add('schedule-pane__field-value--comment')
}
