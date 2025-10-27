// TypeScript types for Web Worker communication

export interface ImageAnalysisResult {
  brightness: string;
  variance: string;
  isBlank: boolean;
  isBlurred: boolean;
  // Scanner-specific issues
  isSkewed: boolean;
  skewAngle: string;
  hasLowContrast: boolean;
  contrast: string;
  hasShadows: boolean;
  shadowPercentage: string;
  hasNoise: boolean;
  noiseLevel: string;
  hasEdgeIssues: boolean;
  edgeQuality: string;
  hasBlackLines: boolean;
  darkRatio: string;
  hasLargeFlatArea: boolean;
  flatAreaPercentage: string;
}

export interface WorkerInitMessage {
  type: "INIT";
}

export interface WorkerAnalyzeMessage {
  type: "ANALYZE";
  imageData: ImageData;
  width: number;
  height: number;
}

export interface WorkerReadyMessage {
  type: "READY";
}

export interface WorkerResultMessage {
  type: "RESULT";
  data: ImageAnalysisResult;
  requestId?: number;
}

export interface WorkerErrorMessage {
  type: "ERROR";
  error: string;
  requestId?: number;
}

export type WorkerMessage = WorkerInitMessage | WorkerAnalyzeMessage;
export type WorkerResponse =
  | WorkerReadyMessage
  | WorkerResultMessage
  | WorkerErrorMessage;
