type DebugLevel = 'info' | 'warn' | 'error' | 'debug';

class DebugLogger {
  private enabled: boolean;
  private levels: Set<DebugLevel>;

  constructor() {
    this.enabled = process.env.NODE_ENV !== 'production';
    this.levels = new Set(['info', 'warn', 'error', 'debug']);
  }

  setLevel(level: DebugLevel, enabled: boolean) {
    if (enabled) {
      this.levels.add(level);
    } else {
      this.levels.delete(level);
    }
  }

  private formatMessage(
    level: DebugLevel,
    message: string
  ): string {
    const timestamp = new Date().toISOString();
    const prefix = `[ModLensAI][${level.toUpperCase()}][${timestamp}]`;
    return `${prefix} ${message}`;
  }

  info(message: string, _data?: any) {
    if (this.enabled && this.levels.has('info')) {
      console.log(this.formatMessage('info', message));
    }
  }

  warn(message: string, data?: any) {
    if (this.enabled && this.levels.has('warn')) {
      console.warn(this.formatMessage('warn', message), data || '');
    }
  }

  error(message: string, data?: any) {
    if (this.levels.has('error')) {
      console.error(this.formatMessage('error', message), data || '');
    }
  }

  debug(message: string, data?: any) {
    if (this.enabled && this.levels.has('debug')) {
      console.debug(this.formatMessage('debug', message), data || '');
    }
  }

  performance<T>(label: string, fn: () => T): T {
    const start = performance.now();
    const result = fn();
    const duration = performance.now() - start;
    this.info(`Performance [${label}]: ${duration.toFixed(2)}ms`);
    return result;
  }

  async performanceAsync<T>(label: string, fn: () => Promise<T>): Promise<T> {
    const start = performance.now();
    const result = await fn();
    const duration = performance.now() - start;
    this.info(`Performance [${label}]: ${duration.toFixed(2)}ms`);
    return result;
  }
}

export const debugLogger = new DebugLogger();
export default debugLogger;
