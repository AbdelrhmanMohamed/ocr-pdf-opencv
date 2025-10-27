import { useEffect, useState, useCallback } from "react";
import type { OCRResult, OCRProgress, OCRLanguage } from "./tesseractTypes";
import { tesseractWorkerSingleton } from "./tesseractWorkerSingleton";

/**
 * Custom hook for managing Tesseract OCR Worker (Singleton Pattern)
 * Benefits:
 * - Single shared worker instance across all components
 * - Non-blocking UI during OCR processing
 * - Automatic worker lifecycle management with reference counting
 * - Memory leak prevention
 * - Arabic text support
 * - Type-safe communication
 */
export function useTesseractWorker(language: OCRLanguage = "ara") {
  const [isReady, setIsReady] = useState(false);
  const [isProcessing, setIsProcessing] = useState(false);
  const [progress, setProgress] = useState<OCRProgress | null>(null);

  // Initialize Tesseract worker singleton
  useEffect(() => {
    const handleReadyChange = (ready: boolean) => {
      setIsReady(ready);
    };

    const handleProgress = (progressData: OCRProgress) => {
      setProgress(progressData);
    };

    // Initialize and increment reference count
    tesseractWorkerSingleton.initialize(
      handleReadyChange,
      handleProgress,
      language
    );

    // Cleanup on unmount - decrement reference count
    return () => {
      tesseractWorkerSingleton.unregisterReadyCallback(handleReadyChange);
      tesseractWorkerSingleton.unregisterProgressCallback(handleProgress);
      tesseractWorkerSingleton.release();
    };
  }, [language]);

  /**
   * Recognize text from image using the singleton worker
   * @param image - HTMLImageElement, HTMLCanvasElement, or image path
   * @param callback - Callback function to receive results
   */
  const recognizeText = useCallback(
    async (
      image: HTMLImageElement | HTMLCanvasElement | string,
      callback: (result: OCRResult | null, error?: string) => void
    ) => {
      if (!isReady) {
        callback(null, "Tesseract worker not ready");
        return;
      }

      if (isProcessing) {
        callback(null, "Already processing an image");
        return;
      }

      setIsProcessing(true);

      try {
        const result = await tesseractWorkerSingleton.recognizeText(image);
        setIsProcessing(false);
        callback(result);
      } catch (error) {
        setIsProcessing(false);
        callback(
          null,
          error instanceof Error ? error.message : "Unknown error"
        );
      }
    },
    [isReady, isProcessing]
  );

  return {
    isReady,
    isProcessing,
    progress,
    recognizeText,
    currentLanguage: tesseractWorkerSingleton.getCurrentLanguage(),
  };
}
