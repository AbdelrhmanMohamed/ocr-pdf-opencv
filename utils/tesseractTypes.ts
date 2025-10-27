// TypeScript types for Tesseract OCR

export interface OCRResult {
  text: string;
  confidence: number;
  words: OCRWord[];
  paragraphs: string[];
  lines: string[];
}

export interface OCRWord {
  text: string;
  confidence: number;
  bbox: {
    x0: number;
    y0: number;
    x1: number;
    y1: number;
  };
}

export interface OCRProgress {
  status: string;
  progress: number;
}

export type OCRLanguage = "ara" | "eng" | "ara+eng";

export interface OCROptions {
  language: OCRLanguage;
  preserveInterwordSpaces?: boolean;
}
