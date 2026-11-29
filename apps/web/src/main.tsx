import { Component, StrictMode, type ReactNode } from 'react';
import { createRoot } from 'react-dom/client';
import { App } from './App';
import { FullDemoError } from './components/FullDemoFallback';
import './index.css';

// Регистрацию service worker выполняет UpdateBanner через useRegisterSW —
// только один вызов, иначе второй registration ломает обновление по кнопке.
class RootErrorBoundary extends Component<{ children: ReactNode }, { error: Error | null }> {
  state: { error: Error | null } = { error: null };

  static getDerivedStateFromError(error: Error) {
    return { error };
  }

  render() {
    if (this.state.error) {
      return <FullDemoError message={this.state.error.message} onRetry={() => window.location.reload()} />;
    }
    return this.props.children;
  }
}

createRoot(document.getElementById('root')!).render(
  <RootErrorBoundary>
    <StrictMode>
      <App />
    </StrictMode>
  </RootErrorBoundary>,
);
