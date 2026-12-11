export class IntegrationError extends Error {
  public readonly statusCode?: number;
  public readonly isTimeout: boolean;
  public readonly retryable: boolean;

  constructor(
    message: string,
    options?: {
      statusCode?: number;
      isTimeout?: boolean;
      retryable?: boolean;
    }
  ) {
    super(message);
    this.name = 'IntegrationError';
    this.statusCode = options?.statusCode;
    this.isTimeout = options?.isTimeout ?? false;

    if (typeof options?.retryable === 'boolean') {
      this.retryable = options.retryable;
    } else if (this.isTimeout) {
      this.retryable = true;
    } else if (typeof this.statusCode === 'number') {
      this.retryable = this.statusCode === 429 || this.statusCode >= 500;
    } else {
      this.retryable = true;
    }
  }
}

export interface RetryOptions {
  maxAttempts: number;
  timeoutMs: number;
  baseDelayMs: number;
  sleepFn?: (ms: number) => Promise<void>;
}

export interface RetryResult<T> {
  success: boolean;
  data?: T;
  error?: string;
  attempts: number;
}

const defaultSleep = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));

function isRetryableError(error: unknown): boolean {
  if (error instanceof IntegrationError) {
    return error.retryable;
  }
  if (error instanceof Error && error.name === 'AbortError') {
    return true;
  }
  return true;
}

async function runWithTimeout<T>(operation: () => Promise<T>, timeoutMs: number): Promise<T> {
  let timer: NodeJS.Timeout | undefined;

  const timeoutPromise = new Promise<never>((_resolve, reject) => {
    timer = setTimeout(() => {
      reject(
        new IntegrationError(`Request timed out after ${timeoutMs}ms`, {
          isTimeout: true,
          retryable: true,
        })
      );
    }, timeoutMs);
  });

  try {
    return await Promise.race([operation(), timeoutPromise]);
  } finally {
    if (timer) {
      clearTimeout(timer);
    }
  }
}

export async function executeWithRetry<T>(
  operation: (attempt: number) => Promise<T>,
  options: RetryOptions
): Promise<RetryResult<T>> {
  const maxAttempts = Math.max(1, options.maxAttempts);
  const sleep = options.sleepFn ?? defaultSleep;
  let lastErrorMessage = 'Unknown integration error';

  for (let attempt = 1; attempt <= maxAttempts; attempt += 1) {
    try {
      const data = await runWithTimeout(() => operation(attempt), options.timeoutMs);
      return {
        success: true,
        data,
        attempts: attempt,
      };
    } catch (error) {
      lastErrorMessage = error instanceof Error ? error.message : String(error);
      const canRetry = attempt < maxAttempts && isRetryableError(error);

      if (!canRetry) {
        return {
          success: false,
          error: lastErrorMessage,
          attempts: attempt,
        };
      }

      const backoffMs = options.baseDelayMs * Math.pow(2, attempt - 1);
      await sleep(backoffMs);
    }
  }

  return {
    success: false,
    error: lastErrorMessage,
    attempts: maxAttempts,
  };
}
