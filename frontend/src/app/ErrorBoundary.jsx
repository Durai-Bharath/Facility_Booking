import { Component } from 'react'

/**
 * Catches a crash while rendering a page so the rest of the app (header, menu) keeps working.
 * The layout gives it key={pathname}, so moving to another page clears the error.
 */
export default class ErrorBoundary extends Component {
  state = { error: null }

  static getDerivedStateFromError(error) {
    return { error }
  }

  componentDidCatch(error, info) {
    console.error('Page crashed:', error, info?.componentStack)
  }

  render() {
    if (!this.state.error) return this.props.children
    return (
      <div role="alert" className="card mx-auto mt-10 max-w-md border-red-200 p-6 text-center">
        <h1 className="text-lg font-semibold text-slate-900">Something went wrong on this page</h1>
        <p className="mt-2 text-sm text-slate-600">Reload the page to try again. If it keeps happening, tell the administrator what you were doing.</p>
        <button
          type="button"
          onClick={() => window.location.reload()}
          className="mt-4 h-10 rounded-lg bg-brand-700 px-4 text-sm font-semibold text-white hover:bg-brand-800"
        >
          Reload page
        </button>
      </div>
    )
  }
}
