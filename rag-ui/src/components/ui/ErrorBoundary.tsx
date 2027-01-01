import { Component, type ErrorInfo, type ReactNode } from "react";

interface ErrorBoundaryProps {
  children: ReactNode;
}

interface ErrorBoundaryState {
  failed: boolean;
}

/** Shows a short message with a way back instead of a blank screen when a page fails to draw. */
export class ErrorBoundary extends Component<ErrorBoundaryProps, ErrorBoundaryState> {
  state: ErrorBoundaryState = { failed: false };

  static getDerivedStateFromError(): ErrorBoundaryState {
    return { failed: true };
  }

  componentDidCatch(error: Error, info: ErrorInfo) {
    // Kept in the browser console for whoever is looking into it.
    console.error("The page could not be shown", error, info.componentStack);
  }

  render() {
    if (!this.state.failed) return this.props.children;
    return (
      <div className="error-state glass-panel" role="alert">
        <h2>Something went wrong on this page</h2>
        <p>Reload to try again. Your chats and documents are not affected.</p>
        <button type="button" className="primary-action" onClick={() => window.location.reload()}>
          Reload
        </button>
      </div>
    );
  }
}
