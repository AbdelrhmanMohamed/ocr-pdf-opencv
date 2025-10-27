import type { ImageAnalysisResult, WorkerResponse } from "./workerTypes";

/**
 * Singleton class for managing a single OpenCV Worker instance
 * Benefits:
 * - Only one worker instance shared across all components
 * - Reference counting for proper lifecycle management
 * - Memory efficient - no duplicate workers
 * - Centralized worker state management
 */
class OpenCVWorkerSingleton {
  private static instance: OpenCVWorkerSingleton | null = null;
  private worker: Worker | null = null;
  private isReady: boolean = false;
  private referenceCount: number = 0;
  private initializationPromise: Promise<void> | null = null;
  private readyCallbacks: Set<(ready: boolean) => void> = new Set();
  private processingCallbacks: Map<
    number,
    (result: ImageAnalysisResult | null, error?: string) => void
  > = new Map();
  private requestId: number = 0;

  private constructor() {}

  /**
   * Get the singleton instance
   */
  public static getInstance(): OpenCVWorkerSingleton {
    if (!OpenCVWorkerSingleton.instance) {
      OpenCVWorkerSingleton.instance = new OpenCVWorkerSingleton();
    }
    return OpenCVWorkerSingleton.instance;
  }

  /**
   * Initialize the worker (called by components when they mount)
   * Uses reference counting to ensure worker persists while any component needs it
   */
  public async initialize(
    onReadyChange: (ready: boolean) => void
  ): Promise<void> {
    this.referenceCount++;
    console.log(`📊 Worker reference count: ${this.referenceCount}`);

    // Add callback to be notified of ready state changes
    this.readyCallbacks.add(onReadyChange);

    // If already ready, immediately notify
    if (this.isReady) {
      onReadyChange(true);
      return Promise.resolve();
    }

    // If initialization is already in progress, wait for it
    if (this.initializationPromise) {
      return this.initializationPromise;
    }

    // Create new worker if it doesn't exist
    if (!this.worker) {
      this.initializationPromise = new Promise<void>((resolve, reject) => {
        console.log("🚀 Initializing OpenCV Worker Singleton...");
        const worker = new Worker("/opencv-worker.js");
        this.worker = worker;

        // Timeout for initialization
        const initTimeout = setTimeout(() => {
          if (!this.isReady) {
            console.error(
              "Worker initialization timeout - OpenCV.js may not be loading"
            );
            reject(new Error("Worker initialization timeout"));
          }
        }, 10000); // 10 second timeout

        // Handle messages from worker
        worker.onmessage = (e: MessageEvent<WorkerResponse>) => {
          this.handleWorkerMessage(e);
        };

        // Handle worker errors
        worker.onerror = (error) => {
          console.error("Worker error:", error);
          clearTimeout(initTimeout);
          this.notifyProcessingCallbacks(null, error.message);
        };

        // Store the resolve function to be called when READY message arrives
        this.readyCallbacks.add((ready) => {
          if (ready) {
            clearTimeout(initTimeout);
            resolve();
          }
        });

        // Initialize OpenCV in worker
        worker.postMessage({ type: "INIT" });
      });

      return this.initializationPromise;
    }

    return Promise.resolve();
  }

  /**
   * Handle messages from the worker
   */
  private handleWorkerMessage(e: MessageEvent<WorkerResponse>): void {
    const { type } = e.data;

    switch (type) {
      case "READY":
        console.log("✅ OpenCV Worker Singleton is ready!");
        this.isReady = true;
        this.notifyReadyCallbacks(true);
        break;

      case "RESULT":
        if (e.data.requestId !== undefined) {
          const callback = this.processingCallbacks.get(e.data.requestId);
          if (callback) {
            callback(e.data.data);
            this.processingCallbacks.delete(e.data.requestId);
          }
        } else {
          // Fallback for workers that don't include requestId
          this.notifyProcessingCallbacks(e.data.data);
        }
        break;

      case "ERROR":
        if (e.data.requestId !== undefined) {
          const callback = this.processingCallbacks.get(e.data.requestId);
          if (callback) {
            callback(null, e.data.error);
            this.processingCallbacks.delete(e.data.requestId);
          }
        } else {
          // Fallback for workers that don't include requestId
          this.notifyProcessingCallbacks(null, e.data.error);
        }
        console.error("Worker error:", e.data.error);
        break;
    }
  }

  /**
   * Notify all ready callbacks
   */
  private notifyReadyCallbacks(ready: boolean): void {
    this.readyCallbacks.forEach((callback) => callback(ready));
  }

  /**
   * Notify processing callbacks (fallback for non-request-id-based messages)
   */
  private notifyProcessingCallbacks(
    result: ImageAnalysisResult | null,
    error?: string
  ): void {
    // Notify the first callback in the map (FIFO behavior)
    const firstEntry = this.processingCallbacks.entries().next();
    if (!firstEntry.done) {
      const [requestId, callback] = firstEntry.value;
      callback(result, error);
      this.processingCallbacks.delete(requestId);
    }
  }

  /**
   * Unregister a ready callback
   */
  public unregisterReadyCallback(callback: (ready: boolean) => void): void {
    this.readyCallbacks.delete(callback);
  }

  /**
   * Decrease reference count and cleanup if no more references
   */
  public release(): void {
    this.referenceCount--;
    console.log(`📊 Worker reference count: ${this.referenceCount}`);

    // Only terminate worker when no components are using it
    if (this.referenceCount <= 0) {
      this.cleanup();
    }
  }

  /**
   * Cleanup worker resources
   */
  private cleanup(): void {
    console.log("🧹 Cleaning up OpenCV Worker Singleton...");

    if (this.worker) {
      this.worker.terminate();
      this.worker = null;
    }

    this.isReady = false;
    this.initializationPromise = null;
    this.readyCallbacks.clear();
    this.processingCallbacks.clear();
    this.referenceCount = 0;

    // Reset singleton instance
    OpenCVWorkerSingleton.instance = null;
  }

  /**
   * Analyze image using the worker
   */
  public analyzeImage(
    imageElement: HTMLImageElement,
    callback: (result: ImageAnalysisResult | null, error?: string) => void
  ): void {
    if (!this.worker || !this.isReady) {
      callback(null, "Worker not ready");
      return;
    }

    try {
      // Create canvas to extract ImageData
      const canvas = document.createElement("canvas");
      canvas.width = imageElement.width;
      canvas.height = imageElement.height;
      const ctx = canvas.getContext("2d");

      if (!ctx) {
        callback(null, "Failed to get canvas context");
        return;
      }

      // Draw image to canvas
      ctx.drawImage(imageElement, 0, 0);

      // Get ImageData
      const imageData = ctx.getImageData(0, 0, canvas.width, canvas.height);

      // Generate unique request ID
      const currentRequestId = this.requestId++;

      // Store callback with request ID
      this.processingCallbacks.set(currentRequestId, callback);

      // Send to worker with request ID
      this.worker.postMessage({
        type: "ANALYZE",
        imageData,
        width: canvas.width,
        height: canvas.height,
        requestId: currentRequestId,
      });
    } catch (error) {
      callback(null, error instanceof Error ? error.message : "Unknown error");
    }
  }

  /**
   * Check if worker is ready
   */
  public getIsReady(): boolean {
    return this.isReady;
  }

  /**
   * Get current processing status
   */
  public getIsProcessing(): boolean {
    return this.processingCallbacks.size > 0;
  }
}

// Export singleton instance
export const opencvWorkerSingleton = OpenCVWorkerSingleton.getInstance();
