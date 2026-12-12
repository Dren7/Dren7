import { Component, ReactNode } from 'react';

interface Props {
  children: ReactNode;
}

interface State {
  hasError: boolean;
  message: string;
}

export class FirebaseErrorBoundary extends Component<Props, State> {
  state: State = { hasError: false, message: '' };

  static getDerivedStateFromError(error: Error): State {
    return { hasError: true, message: error.message };
  }

  render() {
    if (this.state.hasError) {
      return (
        <div className="flex min-h-screen items-center justify-center bg-black p-6 text-xs text-[#ff0033] font-mono">
          <div className="w-full max-w-lg border border-[#ff0033] bg-black p-5 space-y-3">
            <div className="font-bold text-sm">
              [SYSTEM EXCEPTION // PERMISSION OR RUNTIME GUARD]
            </div>
            <p className="text-[#00ff41]/85 break-words">{this.state.message}</p>
            <button
              type="button"
              onClick={() => this.setState({ hasError: false, message: '' })}
              className="min-h-[40px] border border-[#00ff41] bg-[#00ff41]/15 px-4 py-2 font-bold text-[#00ff41] hover:bg-[#00ff41]/25"
            >
              Pulihkan Terminal
            </button>
          </div>
        </div>
      );
    }
    return this.props.children;
  }
}
