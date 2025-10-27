import { useEffect, useState, useCallback, useRef } from "react";
import type { ImageAnalysisResult } from "./workerTypes";
import { opencvWorkerSingleton } from "./opencvWorkerSingleton";

/**
 * Custom hook for managing OpenCV Web Worker (Singleton Pattern)
 * Benefits:
 * - Single shared worker instance across all components
 * - Non-blocking UI during heavy image processing
 * - Automatic worker lifecycle management with reference counting
 * - Memory leak prevention
 * - Type-safe communication
 * - More efficient resource usage
 */
export function useOpenCVWorker() {
  const [isReady, setIsReady] = useState(false);
  const [isProcessing, setIsProcessing] = useState(false);
  const processingRef = useRef<Set<number>>(new Set());

  // Initialize worker singleton
  useEffect(() => {
    const handleReadyChange = (ready: boolean) => {
      setIsReady(ready);
    };

    // Initialize and increment reference count
    opencvWorkerSingleton.initialize(handleReadyChange);

    // Cleanup on unmount - decrement reference count
    return () => {
      opencvWorkerSingleton.unregisterReadyCallback(handleReadyChange);
      opencvWorkerSingleton.release();
    };
  }, []);

  /**
   * Analyze image using the singleton worker
   * @param imageElement - HTMLImageElement to analyze
   * @param callback - Callback function to receive results
   */
  const analyzeImage = useCallback(
    (
      imageElement: HTMLImageElement,
      callback: (result: ImageAnalysisResult | null, error?: string) => void
    ) => {
      if (!isReady) {
        callback(null, "Worker not ready");
        return;
      }

      // Generate unique processing ID for this request
      const processingId = Date.now() + Math.random();
      processingRef.current.add(processingId);
      setIsProcessing(true);

      // Wrap callback to handle processing state
      const wrappedCallback = (
        result: ImageAnalysisResult | null,
        error?: string
      ) => {
        processingRef.current.delete(processingId);

        // Only set isProcessing to false if no other requests are pending
        if (processingRef.current.size === 0) {
          setIsProcessing(false);
        }

        callback(result, error);
      };

      // Use singleton worker to analyze image
      opencvWorkerSingleton.analyzeImage(imageElement, wrappedCallback);
    },
    [isReady]
  );

  return {
    isReady,
    isProcessing,
    analyzeImage,
  };
}
