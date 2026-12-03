import { Component, type ErrorInfo, type ReactNode } from "react";

import { EmptyState, Screen } from "@/components/ui";
import { reportError } from "@/lib/report-error";

/**
 * Catches an error thrown while drawing any screen and shows a calm page instead of a white screen. The error itself is
 * not shown (it may hold details nobody should read off a phone); it goes to the error sink.
 */
export class ErrorBoundary extends Component<{ children: ReactNode }, { failed: boolean }> {
  state = { failed: false };

  static getDerivedStateFromError() {
    return { failed: true };
  }

  componentDidCatch(error: Error, _info: ErrorInfo) {
    reportError(error, "screen");
  }

  render() {
    if (!this.state.failed) return this.props.children;
    return (
      <Screen scroll={false} center>
        <EmptyState
          icon="alert-circle-outline"
          title="Something went wrong"
          description="The app ran into a problem. Nothing you entered was lost on the server. Try again."
          action={{ title: "Try again", onPress: () => this.setState({ failed: false }) }}
        />
      </Screen>
    );
  }
}
