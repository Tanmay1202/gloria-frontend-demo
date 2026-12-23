import React from 'react';

const RELOADED_KEY = 'schnitzelz_reloaded_at';

// Shows a way forward instead of a blank page if something breaks.
export default class ErrorBoundary extends React.Component {
  state = { failed: false };

  static getDerivedStateFromError() {
    return { failed: true };
  }

  componentDidCatch(error) {
    console.error(error);
    // A tab opened before an update asks for files that no longer exist: load the new version once
    if (/dynamically imported module|importing a module|loading chunk/i.test(error?.message || '')) {
      try {
        if (Date.now() - Number(sessionStorage.getItem(RELOADED_KEY) || 0) > 60000) {
          sessionStorage.setItem(RELOADED_KEY, String(Date.now()));
          window.location.reload();
        }
      } catch {
        // Storage blocked: the button below still works
      }
    }
  }

  render() {
    if (!this.state.failed) return this.props.children;
    return (
      <div className="flex min-h-screen items-center justify-center bg-cream-50 p-6 text-center text-bark-900">
        <div className="max-w-sm">
          <h1 className="font-display text-2xl">Something went wrong</h1>
          <p className="mt-2 text-sm text-bark-500">
            Please reload the page. To order by phone, call{' '}
            <a href="tel:+16047582255" className="font-bold text-brand-600 underline">
              604 758 2255
            </a>
            .
          </p>
          <button
            type="button"
            onClick={() => window.location.reload()}
            className="mt-5 rounded-xl bg-brand-500 px-6 py-3 text-sm font-bold text-white hover:bg-brand-700"
          >
            Reload
          </button>
        </div>
      </div>
    );
  }
}
