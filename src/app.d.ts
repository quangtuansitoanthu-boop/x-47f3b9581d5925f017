import type { InternalSession } from './lib/server/auth/types';

declare global {
  type WorkerRateLimiter = {
    limit: (options: { key: string }) => Promise<{ success: boolean }>;
  };

  type WorkerAssetBinding = {
    fetch: (input: RequestInfo | URL, init?: RequestInit) => Promise<Response>;
  };

  type WorkerExecutionContext = {
    waitUntil: (promise: Promise<unknown>) => void;
    passThroughOnException?: () => void;
  };

  type WorkerD1Binding = {
    prepare: (query: string) => unknown;
  };

  type WorkerR2Binding = {
    head: (key: string) => Promise<unknown>;
    get: (key: string) => Promise<unknown>;
    put: (key: string, value: BodyInit | null, options?: unknown) => Promise<unknown>;
    delete: (key: string) => Promise<void>;
  };

  namespace App {
    interface PageState {
      articleId?: string | null;
      homeDivination?: true;
      dreamDetail?: string;
      dharmaJourney?: { principal: string | null; view: string; adminReview?: boolean };
    }

    interface Locals {
      session: InternalSession | null;
      locale?: 'vi' | 'en';
    }

    interface Platform {
      context?: WorkerExecutionContext;
      env: {
        APP_ORIGIN: string;
        ASSETS: WorkerAssetBinding;
        AUTH_NETWORK_RATE_LIMITER?: WorkerRateLimiter;
        AUTH_RATE_LIMITER?: WorkerRateLimiter;
        CLIENT_RATE_LIMITER?: WorkerRateLimiter;
        CLIENT_WRITE_RATE_LIMITER?: WorkerRateLimiter;
        COMMENT_RATE_LIMITER?: WorkerRateLimiter;
        DB: WorkerD1Binding;
        ENVIRONMENT: 'local' | 'staging' | 'production' | string;
        GOOGLE_DRIVE_ROOT_FOLDER_ID?: string;
        GOOGLE_DRIVE_SERVICE_ACCOUNT_JSON?: string;
        LOCAL_PUBLIC_DRIVE_AUDIO_PROXY?: string;
        MEDIA: WorkerR2Binding;
        MEDIA_PUBLIC_BASE_URL: string;
        MIGRATION_SEAL_REQUIRED?: string;
        NATIVE_APP_UPDATES?: string;
        OAUTH_START_GLOBAL_LIMIT?: string;
        PRESENCE_ENABLED?: string;
        PRESENCE_RATE_LIMITER?: WorkerRateLimiter;
        RATE_LIMIT_SALT?: string;
        REQUEST_GUARD_ENABLED?: string;
        REQUEST_RATE_LIMITER?: WorkerRateLimiter;
        UPLOAD_RATE_LIMITER?: WorkerRateLimiter;
        VIEW_RATE_LIMITER?: WorkerRateLimiter;
        WRITE_RATE_LIMITER?: WorkerRateLimiter;
      };
    }
  }
}

export {};
