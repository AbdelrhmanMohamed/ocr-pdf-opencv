import { createWorker, type Worker } from "tesseract.js";
import type {
  OCRResult,
  OCRProgress,
  OCRLanguage,
  OCRWord,
} from "./tesseractTypes";

/**
 * Singleton class for managing a single Tesseract Worker instance
 * Benefits:
 * - Only one worker instance shared across all components
 * - Reference counting for proper lifecycle management
 * - Memory efficient - no duplicate workers
 * - Centralized OCR state management
 * - Arabic text support
 */
class TesseractWorkerSingleton {
  private static instance: TesseractWorkerSingleton | null = null;
  private worker: Worker | null = null;
  private isReady: boolean = false;
  private referenceCount: number = 0;
  private initializationPromise: Promise<void> | null = null;
  private currentLanguage: OCRLanguage = "ara";
  private readyCallbacks: Set<(ready: boolean) => void> = new Set();
  private progressCallbacks: Set<(progress: OCRProgress) => void> = new Set();

  private constructor() {}

  /**
   * Get the singleton instance
   */
  public static getInstance(): TesseractWorkerSingleton {
    if (!TesseractWorkerSingleton.instance) {
      TesseractWorkerSingleton.instance = new TesseractWorkerSingleton();
    }
    return TesseractWorkerSingleton.instance;
  }

  /**
   * Initialize the Tesseract worker
   */
  public async initialize(
    onReadyChange: (ready: boolean) => void,
    onProgress?: (progress: OCRProgress) => void,
    language: OCRLanguage = "ara"
  ): Promise<void> {
    this.referenceCount++;
    console.log(`📊 Tesseract Worker reference count: ${this.referenceCount}`);

    // Add callbacks
    this.readyCallbacks.add(onReadyChange);
    if (onProgress) {
      this.progressCallbacks.add(onProgress);
    }

    // If already ready with same language, immediately notify
    if (this.isReady && this.currentLanguage === language) {
      onReadyChange(true);
      return Promise.resolve();
    }

    // If language changed, reinitialize
    if (this.isReady && this.currentLanguage !== language) {
      console.log(
        `🔄 Language changed from ${this.currentLanguage} to ${language}, reinitializing...`
      );
      await this.cleanup(false);
      this.currentLanguage = language;
    }

    // If initialization is already in progress, wait for it
    if (this.initializationPromise) {
      return this.initializationPromise;
    }

    // Create new worker if it doesn't exist
    if (!this.worker) {
      this.currentLanguage = language;
      this.initializationPromise = this.createWorker(language);
      return this.initializationPromise;
    }

    return Promise.resolve();
  }

  /**
   * Create and initialize Tesseract worker
   */
  private async createWorker(language: OCRLanguage): Promise<void> {
    try {
      console.log(
        `🚀 Initializing Tesseract Worker Singleton with language: ${language}...`
      );

      const worker = await createWorker(language, 1, {
        logger: (m) => {
          console.log(
            `Tesseract: ${m.status} - ${(m.progress * 100).toFixed(0)}%`
          );
          this.notifyProgressCallbacks({
            status: m.status,
            progress: m.progress,
          });
        },
      });

      this.worker = worker;
      this.isReady = true;

      console.log("✅ Tesseract Worker Singleton is ready!");
      this.notifyReadyCallbacks(true);
      this.initializationPromise = null;
    } catch (error) {
      console.error("Failed to initialize Tesseract worker:", error);
      this.initializationPromise = null;
      throw error;
    }
  }

  /**
   * Notify all ready callbacks
   */
  private notifyReadyCallbacks(ready: boolean): void {
    this.readyCallbacks.forEach((callback) => callback(ready));
  }

  /**
   * Notify all progress callbacks
   */
  private notifyProgressCallbacks(progress: OCRProgress): void {
    this.progressCallbacks.forEach((callback) => callback(progress));
  }

  /**
   * Unregister callbacks
   */
  public unregisterReadyCallback(callback: (ready: boolean) => void): void {
    this.readyCallbacks.delete(callback);
  }

  public unregisterProgressCallback(
    callback: (progress: OCRProgress) => void
  ): void {
    this.progressCallbacks.delete(callback);
  }

  /**
   * Decrease reference count and cleanup if no more references
   */
  public async release(): Promise<void> {
    this.referenceCount--;
    console.log(`📊 Tesseract Worker reference count: ${this.referenceCount}`);

    // Only terminate worker when no components are using it
    if (this.referenceCount <= 0) {
      await this.cleanup(true);
    }
  }

  /**
   * Cleanup worker resources
   */
  private async cleanup(resetInstance: boolean): Promise<void> {
    console.log("🧹 Cleaning up Tesseract Worker Singleton...");

    if (this.worker) {
      await this.worker.terminate();
      this.worker = null;
    }

    this.isReady = false;
    this.initializationPromise = null;

    if (resetInstance) {
      this.readyCallbacks.clear();
      this.progressCallbacks.clear();
      this.referenceCount = 0;
      TesseractWorkerSingleton.instance = null;
    }
  }

  /**
   * Recognize text from image
   */
  public async recognizeText(
    image: HTMLImageElement | HTMLCanvasElement | string
  ): Promise<OCRResult> {
    if (!this.worker || !this.isReady) {
      throw new Error("Tesseract worker not ready");
    }

    try {
      const result = await this.worker.recognize(image);
      const { data } = result;

      // Tesseract.js data structure - accessing nested data properly
      const words: OCRWord[] = [];
      const paragraphs: string[] = [];
      const lines: string[] = [];

      // Type assertion for Tesseract's response structure
      const tessData = data as any;

      // Extract lines and their words
      if (tessData.lines) {
        for (const line of tessData.lines) {
          lines.push(line.text);
          if (line.words) {
            for (const word of line.words) {
              words.push({
                text: word.text,
                confidence: word.confidence,
                bbox: {
                  x0: word.bbox.x0,
                  y0: word.bbox.y0,
                  x1: word.bbox.x1,
                  y1: word.bbox.y1,
                },
              });
            }
          }
        }
      }

      // Extract paragraphs
      if (tessData.paragraphs) {
        for (const paragraph of tessData.paragraphs) {
          paragraphs.push(paragraph.text);
        }
      }

      return {
        text: data.text || "",
        confidence: data.confidence || 0,
        words,
        paragraphs,
        lines,
      };
    } catch (error) {
      throw new Error(
        `OCR recognition failed: ${
          error instanceof Error ? error.message : "Unknown error"
        }`
      );
    }
  }

  /**
   * Check if worker is ready
   */
  public getIsReady(): boolean {
    return this.isReady;
  }

  /**
   * Get current language
   */
  public getCurrentLanguage(): OCRLanguage {
    return this.currentLanguage;
  }
}

// Export singleton instance
export const tesseractWorkerSingleton = TesseractWorkerSingleton.getInstance();
