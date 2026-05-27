type PerformanceMetric = {
  name: string;
  duration: number;
  timestamp: number;
};

class PerformanceMonitor {
  private metrics: PerformanceMetric[] = [];
  private maxMetrics: number = 1000;

  track(name: string, duration: number) {
    this.metrics.push({
      name,
      duration,
      timestamp: Date.now(),
    });

    // Keep only recent metrics
    if (this.metrics.length > this.maxMetrics) {
      this.metrics = this.metrics.slice(-this.maxMetrics);
    }
  }

  getAverageDuration(name: string): number {
    const relevant = this.metrics.filter((m) => m.name === name);
    if (relevant.length === 0) return 0;
    return relevant.reduce((sum, m) => sum + m.duration, 0) / relevant.length;
  }

  getSlowestOperations(limit: number = 10): PerformanceMetric[] {
    return [...this.metrics]
      .sort((a, b) => b.duration - a.duration)
      .slice(0, limit);
  }

  getStats() {
    const names = [...new Set(this.metrics.map((m) => m.name))];
    return names.map((name) => ({
      operation: name,
      count: this.metrics.filter((m) => m.name === name).length,
      averageMs: this.getAverageDuration(name).toFixed(2),
      maxMs: Math.max(
        ...this.metrics.filter((m) => m.name === name).map((m) => m.duration)
      ).toFixed(2),
    }));
  }

  clear() {
    this.metrics = [];
  }
}

export const performanceMonitor = new PerformanceMonitor();
export default performanceMonitor;
