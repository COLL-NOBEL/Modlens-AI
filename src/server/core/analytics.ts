type AnalyticsEvent = {
  event: string;
  timestamp: number;
  data?: Record<string, any>;
};

type UsageStats = {
  totalSummaries: number;
  postSummaries: number;
  commentSummaries: number;
  moderationActions: {
    approved: number;
    removedWithWarning: number;
    removedSilently: number;
  };
  averageHostilityScore: number;
  averageSlangScore: number;
  topSlangTerms: Array<{ term: string; count: number }>;
  aiUsageCount: number;
  fallbackCount: number;
  cacheHits: number;
  cacheMisses: number;
};

class AnalyticsService {
  private events: AnalyticsEvent[];
  private stats: UsageStats;
  private startTime: number;

  constructor() {
    this.events = [];
    this.startTime = Date.now();
    this.stats = {
      totalSummaries: 0,
      postSummaries: 0,
      commentSummaries: 0,
      moderationActions: {
        approved: 0,
        removedWithWarning: 0,
        removedSilently: 0,
      },
      averageHostilityScore: 0,
      averageSlangScore: 0,
      topSlangTerms: [],
      aiUsageCount: 0,
      fallbackCount: 0,
      cacheHits: 0,
      cacheMisses: 0,
    };
  }

  /**
   * Track a summary event
   */
  trackSummary(data: {
    source: 'post' | 'comment';
    hostilityScore: number;
    slangScore: number;
    usedAI: boolean;
    fromCache: boolean;
    slangs: Array<{ term: string }>;
  }) {
    this.stats.totalSummaries++;

    if (data.source === 'post') {
      this.stats.postSummaries++;
    } else {
      this.stats.commentSummaries++;
    }

    // Update averages
    const totalSummaries = this.stats.totalSummaries;
    this.stats.averageHostilityScore =
      (this.stats.averageHostilityScore * (totalSummaries - 1) +
        data.hostilityScore) /
      totalSummaries;
    this.stats.averageSlangScore =
      (this.stats.averageSlangScore * (totalSummaries - 1) + data.slangScore) /
      totalSummaries;

    // Track AI vs fallback
    if (data.usedAI) {
      this.stats.aiUsageCount++;
    } else {
      this.stats.fallbackCount++;
    }

    // Track cache
    if (data.fromCache) {
      this.stats.cacheHits++;
    } else {
      this.stats.cacheMisses++;
    }

    // Track slang terms
    data.slangs.forEach((slang) => {
      const existing = this.stats.topSlangTerms.find(
        (t) => t.term === slang.term
      );
      if (existing) {
        existing.count++;
      } else {
        this.stats.topSlangTerms.push({ term: slang.term, count: 1 });
      }
    });

    // Sort slang terms by count
    this.stats.topSlangTerms.sort((a, b) => b.count - a.count);

    // Keep only top 20
    this.stats.topSlangTerms = this.stats.topSlangTerms.slice(0, 20);

    this.events.push({
      event: 'summary',
      timestamp: Date.now(),
      data,
    });

    console.log('Analytics: Summary tracked', {
      source: data.source,
      hostilityScore: data.hostilityScore,
      slangScore: data.slangScore,
      usedAI: data.usedAI,
      fromCache: data.fromCache,
    });
  }

  /**
   * Track moderation action
   */
  trackModeration(action: 'approve' | 'remove_warn' | 'remove_silent') {
    switch (action) {
      case 'approve':
        this.stats.moderationActions.approved++;
        break;
      case 'remove_warn':
        this.stats.moderationActions.removedWithWarning++;
        break;
      case 'remove_silent':
        this.stats.moderationActions.removedSilently++;
        break;
    }

    this.events.push({
      event: 'moderation',
      timestamp: Date.now(),
      data: { action },
    });

    console.log('Analytics: Moderation tracked', { action });
  }

  /**
   * Get current statistics
   */
  getStats(): UsageStats & { uptime: number; recentEvents: number } {
    return {
      ...this.stats,
      uptime: Date.now() - this.startTime,
      recentEvents: this.events.filter(
        (e) => Date.now() - e.timestamp < 3600000 // Last hour
      ).length,
    };
  }

  /**
   * Get recent events
   */
  getRecentEvents(limit: number = 10): AnalyticsEvent[] {
    return this.events.slice(-limit).reverse();
  }

  /**
   * Reset analytics
   */
  reset() {
    this.events = [];
    this.startTime = Date.now();
    this.stats = {
      totalSummaries: 0,
      postSummaries: 0,
      commentSummaries: 0,
      moderationActions: {
        approved: 0,
        removedWithWarning: 0,
        removedSilently: 0,
      },
      averageHostilityScore: 0,
      averageSlangScore: 0,
      topSlangTerms: [],
      aiUsageCount: 0,
      fallbackCount: 0,
      cacheHits: 0,
      cacheMisses: 0,
    };
  }
}

// Singleton instance
export const analyticsService = new AnalyticsService();

export default analyticsService;
