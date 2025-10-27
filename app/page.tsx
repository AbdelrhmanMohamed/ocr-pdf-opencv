"use client";
import { useState } from "react";
import Image from "next/image";
import { useOpenCVWorker } from "@/utils/useOpenCVWorker";
import { useTesseractWorker } from "@/utils/useTesseractWorker";
import type { ImageAnalysisResult } from "@/utils/workerTypes";
import type { OCRResult } from "@/utils/tesseractTypes";

export default function ImageAnalyzer() {
  const [result, setResult] = useState<ImageAnalysisResult | null>(null);
  const [ocrResult, setOcrResult] = useState<OCRResult | null>(null);
  const [preview, setPreview] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [selectedLanguage, setSelectedLanguage] = useState<
    "ara" | "eng" | "ara+eng"
  >("ara");

  // 🚀 Use optimized Web Workers for non-blocking processing
  const {
    isReady: isOpenCVReady,
    isProcessing: isOpenCVProcessing,
    analyzeImage,
  } = useOpenCVWorker();

  const {
    isReady: isTesseractReady,
    isProcessing: isTesseractProcessing,
    progress: tesseractProgress,
    recognizeText,
  } = useTesseractWorker(selectedLanguage);

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    setError(null);
    setResult(null);
    setOcrResult(null);

    const reader = new FileReader();
    reader.onload = (ev) => {
      const base64 = ev.target?.result as string;
      setPreview(base64);

      // Create image element for analysis
      const imgElement = document.createElement("img");
      imgElement.src = base64;

      imgElement.onload = () => {
        // 1. Analyze image quality using OpenCV Worker (non-blocking)
        analyzeImage(imgElement, (analysisResult, analysisError) => {
          if (analysisError) {
            setError(analysisError);
          } else if (analysisResult) {
            setResult(analysisResult);
          }
        });

        // 2. Extract text using Tesseract OCR Worker (non-blocking)
        recognizeText(imgElement, (ocrData, ocrError) => {
          if (ocrError) {
            console.error("OCR Error:", ocrError);
            setError((prev) =>
              prev ? `${prev} | OCR: ${ocrError}` : ocrError
            );
          } else if (ocrData) {
            setOcrResult(ocrData);
          }
        });
      };

      imgElement.onerror = () => {
        setError("Failed to load image");
      };
    };
    reader.readAsDataURL(file);
  };

  return (
    <div className="p-6 space-y-4">
      <h2 className="text-lg font-semibold">
        Image Quality Analysis & OCR (OpenCV.js + Tesseract.js + Web Workers)
      </h2>

      <div className="space-y-2">
        {/* Language Selector */}
        <div className="flex items-center gap-4">
          <label className="text-sm font-medium">OCR Language:</label>
          <select
            value={selectedLanguage}
            onChange={(e) =>
              setSelectedLanguage(e.target.value as "ara" | "eng" | "ara+eng")
            }
            className="px-3 py-2 border rounded text-sm"
            disabled={!isOpenCVReady || !isTesseractReady}
          >
            <option value="ara">Arabic (العربية)</option>
            <option value="eng">English</option>
            <option value="ara+eng">Arabic + English</option>
          </select>
        </div>

        {/* File Input */}
        <input
          type="file"
          accept="image/*"
          onChange={handleFileChange}
          disabled={
            !isOpenCVReady ||
            !isTesseractReady ||
            isOpenCVProcessing ||
            isTesseractProcessing
          }
          className={
            !isOpenCVReady ||
            !isTesseractReady ||
            isOpenCVProcessing ||
            isTesseractProcessing
              ? "opacity-50 cursor-not-allowed"
              : ""
          }
        />

        {/* Status Messages */}
        {!isOpenCVReady && (
          <p className="text-sm text-gray-500 mt-1">
            ⏳ Loading OpenCV Worker...
          </p>
        )}
        {!isTesseractReady && (
          <p className="text-sm text-gray-500 mt-1">
            ⏳ Loading Tesseract OCR Worker...
          </p>
        )}
        {tesseractProgress && !isTesseractReady && (
          <p className="text-sm text-blue-500 mt-1">
            📥 {tesseractProgress.status}:{" "}
            {(tesseractProgress.progress * 100).toFixed(0)}%
          </p>
        )}
        {isOpenCVProcessing && (
          <p className="text-sm text-blue-600 mt-1 animate-pulse">
            🔄 Analyzing image quality... (processing in background)
          </p>
        )}
        {isTesseractProcessing && (
          <p className="text-sm text-purple-600 mt-1 animate-pulse">
            📝 Extracting text with OCR... (processing in background)
          </p>
        )}
        {error && (
          <p className="text-sm text-red-600 mt-1">❌ Error: {error}</p>
        )}
      </div>

      {preview && (
        <Image
          src={preview}
          alt="Preview"
          width={256}
          height={256}
          className="w-64 h-auto rounded border"
          unoptimized
        />
      )}

      {/* OCR Results */}
      {ocrResult && (
        <div className="bg-purple-50 p-4 rounded border border-purple-200">
          <h3 className="font-semibold mb-2 text-purple-800">
            📝 Extracted Text (OCR)
          </h3>
          <div className="space-y-2">
            <div className="bg-white p-3 rounded border">
              <p className="text-sm text-gray-600 mb-1">
                Confidence: {ocrResult.confidence.toFixed(2)}%
              </p>
              <div
                contentEditable
                suppressContentEditableWarning
                spellCheck={true}
                lang={selectedLanguage.includes("ara") ? "ar" : "en"}
                className="text-base whitespace-pre-wrap font-arabic"
                style={{
                  direction: selectedLanguage.includes("ara") ? "rtl" : "ltr",
                }}
              >
                {ocrResult.text || "(No text detected)"}
              </div>
            </div>

            {/* Statistics */}
            <div className="grid grid-cols-3 gap-2 text-sm">
              <div className="bg-white p-2 rounded text-center">
                <p className="text-gray-600">Words</p>
                <p className="font-semibold">{ocrResult.words.length}</p>
              </div>
              <div className="bg-white p-2 rounded text-center">
                <p className="text-gray-600">Lines</p>
                <p className="font-semibold">{ocrResult.lines.length}</p>
              </div>
              <div className="bg-white p-2 rounded text-center">
                <p className="text-gray-600">Paragraphs</p>
                <p className="font-semibold">{ocrResult.paragraphs.length}</p>
              </div>
            </div>
          </div>
        </div>
      )}

      {result && (
        <div className="text-sm mt-3 space-y-4">
          {/* Basic Analysis */}
          <div className="bg-gray-100 p-4 rounded">
            <h3 className="font-semibold mb-2">📊 Basic Analysis</h3>
            <p>💡 Brightness: {result.brightness}</p>
            <p>📉 Clarity (Variance): {result.variance}</p>
            <p>
              🧾 Status:{" "}
              {result.isBlank
                ? "⚠️ Image is blank"
                : result.isBlurred
                ? "⚠️ Image is blurred"
                : "✅ Image is clear"}
            </p>
          </div>

          {/* Scanner-Specific Issues */}
          <div className="bg-blue-50 p-4 rounded border border-blue-200">
            <h3 className="font-semibold mb-2 text-blue-800">
              🖨️ Scanner Issues
            </h3>

            <div className="space-y-2">
              {/* Skew Detection */}
              <div
                className={
                  result.isSkewed
                    ? "text-red-600 font-medium"
                    : "text-green-600"
                }
              >
                {result.isSkewed ? "⚠️" : "✅"} Skew/Tilt: {result.skewAngle}°
                {result.isSkewed && " (Image is skewed)"}
              </div>

              {/* Contrast */}
              <div
                className={
                  result.hasLowContrast
                    ? "text-red-600 font-medium"
                    : "text-green-600"
                }
              >
                {result.hasLowContrast ? "⚠️" : "✅"} Contrast:{" "}
                {result.contrast}
                {result.hasLowContrast && " (Low contrast)"}
              </div>

              {/* Shadows */}
              <div
                className={
                  result.hasShadows
                    ? "text-red-600 font-medium"
                    : "text-green-600"
                }
              >
                {result.hasShadows ? "⚠️" : "✅"} Shadows:{" "}
                {result.shadowPercentage}%
                {result.hasShadows && " (Too many shadows)"}
              </div>

              {/* Noise */}
              <div
                className={
                  result.hasNoise
                    ? "text-red-600 font-medium"
                    : "text-green-600"
                }
              >
                {result.hasNoise ? "⚠️" : "✅"} Noise: {result.noiseLevel}
                {result.hasNoise && " (High noise level)"}
              </div>

              {/* Edge Quality */}
              <div
                className={
                  result.hasEdgeIssues
                    ? "text-red-600 font-medium"
                    : "text-green-600"
                }
              >
                {result.hasEdgeIssues ? "⚠️" : "✅"} Edge Quality:{" "}
                {result.edgeQuality}
                {result.hasEdgeIssues && " (Weak edges)"}
              </div>

              {/* Black Lines / Dark Areas */}
              <div
                className={
                  result.hasBlackLines
                    ? "text-red-600 font-medium"
                    : "text-green-600"
                }
              >
                {result.hasBlackLines ? "⚠️" : "✅"} Dark Areas:{" "}
                {result.darkRatio}%
                {result.hasBlackLines &&
                  " (Excessive black lines or dark areas)"}
              </div>

              {/* Large Flat Areas */}
              <div
                className={
                  result.hasLargeFlatArea
                    ? "text-red-600 font-medium"
                    : "text-green-600"
                }
              >
                {result.hasLargeFlatArea ? "⚠️" : "✅"} Flat Areas:{" "}
                {result.flatAreaPercentage}%
                {result.hasLargeFlatArea && " (Large uniform regions detected)"}
              </div>
            </div>
          </div>

          {/* Overall Quality Summary */}
          <div
            className={`p-4 rounded border-2 ${
              result.isBlank ||
              result.isBlurred ||
              result.isSkewed ||
              result.hasLowContrast ||
              result.hasShadows ||
              result.hasNoise ||
              result.hasEdgeIssues ||
              result.hasBlackLines ||
              result.hasLargeFlatArea
                ? "bg-red-50 border-red-300"
                : "bg-green-50 border-green-300"
            }`}
          >
            <h3 className="font-semibold mb-2">
              {result.isBlank ||
              result.isBlurred ||
              result.isSkewed ||
              result.hasLowContrast ||
              result.hasShadows ||
              result.hasNoise ||
              result.hasEdgeIssues ||
              result.hasBlackLines ||
              result.hasLargeFlatArea
                ? "❌ Scan quality issues detected"
                : "✅ Excellent scan quality"}
            </h3>
            {(result.isBlank ||
              result.isBlurred ||
              result.isSkewed ||
              result.hasLowContrast ||
              result.hasShadows ||
              result.hasNoise ||
              result.hasEdgeIssues ||
              result.hasBlackLines ||
              result.hasLargeFlatArea) && (
              <p className="text-sm text-gray-700">
                Please rescan ensuring:
                {result.isSkewed && " • Document is properly aligned"}
                {result.hasLowContrast && " • Contrast settings are adjusted"}
                {result.hasShadows && " • Even lighting without shadows"}
                {result.hasNoise && " • Scanner surface is clean"}
                {result.isBlurred && " • Document is stable during scanning"}
                {result.hasEdgeIssues && " • Document edges are clear"}
                {result.hasBlackLines &&
                  " • No excessive black lines or dark areas"}
                {result.hasLargeFlatArea &&
                  " • Document has content (not blank/uniform areas)"}
              </p>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
