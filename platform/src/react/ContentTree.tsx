import { Component, type JSX, type ReactNode } from 'react'

type ContentProps = { render: () => ReactNode }

/** What `render` returns, or the error when it or its result throws. */
export function ContentTree({ render }: ContentProps): JSX.Element {
  return (
    <ErrorFallback>
      <Content render={render} />
    </ErrorFallback>
  )
}

// A component, so that an error in `render` reaches the boundary too.
function Content({ render }: ContentProps): ReactNode {
  return render()
}

/** Shows an error of its children in their place. React logs it. */
class ErrorFallback extends Component<{ children: ReactNode }, { failure: string | null }> {
  override state = { failure: null }

  static getDerivedStateFromError(error: unknown): { failure: string } {
    return { failure: error instanceof Error ? error.message : String(error) }
  }

  override render(): ReactNode {
    const { failure } = this.state
    if (failure === null) return this.props.children
    return (
      <p role="alert" style={{ margin: 0, padding: 'var(--space-4)', overflowWrap: 'anywhere' }}>
        This section stopped working: {failure}
      </p>
    )
  }
}
