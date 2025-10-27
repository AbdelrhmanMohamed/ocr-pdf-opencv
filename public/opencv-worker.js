// OpenCV Web Worker for Image Analysis
// This worker runs in a separate thread to avoid blocking the UI

let cv = null;
let isOpenCVReady = false;

// Load OpenCV.js in the worker context
try {
  self.importScripts("/opencv.js");
  console.log("OpenCV.js script loaded in worker");
} catch (error) {
  console.error("Failed to load opencv.js:", error);
  self.postMessage({
    type: "ERROR",
    error: "Failed to load OpenCV.js: " + error.message,
  });
}

// Wait for OpenCV to be ready
self.addEventListener("message", function (e) {
  const { type, imageData } = e.data;

  if (type === "INIT") {
    // Check if OpenCV is already initialized
    if (isOpenCVReady) {
      self.postMessage({ type: "READY" });
      return;
    }

    // Wait for OpenCV to initialize
    const checkOpenCV = () => {
      if (typeof self.cv !== "undefined" && self.cv.getBuildInformation) {
        cv = self.cv;
        isOpenCVReady = true;
        console.log(
          "✅ OpenCV initialized in worker:",
          cv.getBuildInformation()
        );
        self.postMessage({ type: "READY" });
      } else {
        // Check again in 100ms
        setTimeout(checkOpenCV, 100);
      }
    };

    // Start checking
    checkOpenCV();
    return;
  }

  if (type === "ANALYZE") {
    if (!isOpenCVReady || !cv) {
      self.postMessage({ type: "ERROR", error: "OpenCV is not ready yet" });
      return;
    }

    try {
      const result = analyzeImageOptimized(imageData);
      self.postMessage({ type: "RESULT", data: result });
    } catch (error) {
      console.error("Analysis error:", error);
      self.postMessage({ type: "ERROR", error: error.message });
    }
  }
});

/**
 * Optimized image analysis function
 * Key optimizations:
 * - Reuse Mat objects where possible
 * - Reduce redundant operations
 * - Use efficient data types
 * - Batch similar operations
 */
function analyzeImageOptimized(imageData) {
  // Create source image from ImageData
  const src = cv.matFromImageData(imageData);
  const gray = new cv.Mat();

  // Convert to grayscale once and reuse
  cv.cvtColor(src, gray, cv.COLOR_RGBA2GRAY);

  // Prepare reusable Mat objects
  const tempMat1 = new cv.Mat();
  const tempMat2 = new cv.Mat();
  const mean = new cv.Mat();
  const stddev = new cv.Mat();

  // 🔹 1. BLUR DETECTION (Optimized with Laplacian)
  cv.Laplacian(gray, tempMat1, cv.CV_64F);
  cv.meanStdDev(tempMat1, mean, stddev);
  const variance = Math.pow(stddev.data64F[0], 2);

  // 🔹 2. BRIGHTNESS ANALYSIS (Single operation)
  const brightness = cv.mean(gray)[0];

  // Quick checks for blank images
  const isVeryBright = brightness > 245;
  const isVeryDark = brightness < 10;
  const isLowDetail = variance < 50;
  const isBlank = (isVeryBright && isLowDetail) || isVeryDark;
  const isBlurred = variance < 150 && !isBlank;

  // 🔹 3. SKEW DETECTION (Optimized with Canny + Hough)
  let skewAngle = 0;
  let isSkewed = false;

  // Use tempMat1 for edges (reuse existing Mat)
  cv.Canny(gray, tempMat1, 50, 150);
  const lines = new cv.Mat();

  // Optimized Hough parameters for faster processing
  cv.HoughLinesP(tempMat1, lines, 1, Math.PI / 180, 80, 80, 10);

  if (lines.rows > 0) {
    const angles = [];
    const maxLines = Math.min(lines.rows, 50); // Limit to 50 lines for performance

    for (let i = 0; i < maxLines; i++) {
      const x1 = lines.data32S[i * 4];
      const y1 = lines.data32S[i * 4 + 1];
      const x2 = lines.data32S[i * 4 + 2];
      const y2 = lines.data32S[i * 4 + 3];
      const angle = Math.atan2(y2 - y1, x2 - x1) * (180 / Math.PI);

      // Filter angles close to horizontal or vertical
      if (Math.abs(angle) < 45 || Math.abs(angle) > 135) {
        angles.push(angle);
      }
    }

    if (angles.length > 0) {
      skewAngle = angles.reduce((a, b) => a + b, 0) / angles.length;
      isSkewed = Math.abs(skewAngle) > 2;
    }
  }

  // 🔹 4. CONTRAST DETECTION (Already have mean/stddev, reuse)
  cv.meanStdDev(gray, mean, stddev);
  const contrast = stddev.data64F[0];
  const hasLowContrast = contrast < 26;

  // 🔹 5. SHADOW DETECTION (Optimized)
  // Reuse tempMat1 for blurred image
  cv.GaussianBlur(gray, tempMat1, new cv.Size(21, 21), 0);
  cv.absdiff(gray, tempMat1, tempMat2);
  cv.threshold(tempMat2, tempMat2, 20, 255, cv.THRESH_BINARY);

  const shadowPixels = cv.countNonZero(tempMat2);
  const totalPixels = gray.rows * gray.cols;
  const shadowPercentage = (shadowPixels / totalPixels) * 100;
  const hasShadows = shadowPercentage > 20;

  // 🔹 6. NOISE DETECTION (Optimized)
  cv.medianBlur(gray, tempMat1, 5);
  cv.absdiff(gray, tempMat1, tempMat2);
  cv.meanStdDev(tempMat2, mean, stddev);
  const noiseLevel = mean.data64F[0];
  const hasNoise = noiseLevel > 8;

  // 🔹 7. EDGE QUALITY DETECTION (Optimized Sobel)
  // Use CV_16S for better performance than CV_64F
  const sobelX = new cv.Mat();
  const sobelY = new cv.Mat();
  cv.Sobel(gray, sobelX, cv.CV_16S, 1, 0, 3);
  cv.Sobel(gray, sobelY, cv.CV_16S, 0, 1, 3);

  // Calculate magnitude
  cv.convertScaleAbs(sobelX, tempMat1);
  cv.convertScaleAbs(sobelY, tempMat2);
  cv.addWeighted(tempMat1, 0.5, tempMat2, 0.5, 0, tempMat1);

  cv.meanStdDev(tempMat1, mean, stddev);
  const edgeQuality = stddev.data64F[0];
  const hasEdgeIssues = edgeQuality < 20;

  // 🔹 8. BLACK LINES / DARK AREAS DETECTION (Optimized)
  cv.threshold(gray, tempMat1, 40, 255, cv.THRESH_BINARY_INV);

  // Morphological operation to clean noise
  const kernel = cv.getStructuringElement(cv.MORPH_RECT, new cv.Size(5, 5));
  cv.morphologyEx(tempMat1, tempMat1, cv.MORPH_OPEN, kernel);

  const darkPixels = cv.countNonZero(tempMat1);
  const darkRatio = darkPixels / totalPixels;
  const hasBlackLines = darkRatio > 0.05;

  // 🔹 9. LARGE FLAT AREA DETECTION (Optimized)
  // Divides image into blocks and checks for uniform regions
  const blockSize = 32; // 32x32 pixel blocks for efficient processing
  const rowBlocks = Math.floor(gray.rows / blockSize);
  const colBlocks = Math.floor(gray.cols / blockSize);
  let flatBlockCount = 0;
  const totalBlocks = rowBlocks * colBlocks;
  const varianceThreshold = 15; // Low variance indicates flat area

  // Sample blocks across the image
  for (let r = 0; r < rowBlocks; r++) {
    for (let c = 0; c < colBlocks; c++) {
      const x = c * blockSize;
      const y = r * blockSize;

      // Extract region of interest (ROI)
      const roi = gray.roi(new cv.Rect(x, y, blockSize, blockSize));

      // Calculate variance for this block
      const blockMean = new cv.Mat();
      const blockStdDev = new cv.Mat();
      cv.meanStdDev(roi, blockMean, blockStdDev);
      const blockVariance = Math.pow(blockStdDev.data64F[0], 2);

      // Check if this block is flat
      if (blockVariance < varianceThreshold) {
        flatBlockCount++;
      }

      // Cleanup
      roi.delete();
      blockMean.delete();
      blockStdDev.delete();
    }
  }

  const flatAreaPercentage = (flatBlockCount / totalBlocks) * 100;
  const hasLargeFlatArea = flatAreaPercentage > 30; // More than 30% flat blocks

  // Prepare results
  const results = {
    brightness: brightness.toFixed(2),
    variance: variance.toFixed(2),
    isBlank,
    isBlurred,
    isSkewed,
    skewAngle: skewAngle.toFixed(2),
    hasLowContrast,
    contrast: contrast.toFixed(2),
    hasShadows,
    shadowPercentage: shadowPercentage.toFixed(2),
    hasNoise,
    noiseLevel: noiseLevel.toFixed(2),
    hasEdgeIssues,
    edgeQuality: edgeQuality.toFixed(2),
    hasBlackLines,
    darkRatio: (darkRatio * 100).toFixed(2),
    hasLargeFlatArea,
    flatAreaPercentage: flatAreaPercentage.toFixed(2),
  };

  // CRITICAL: Clean up all Mat objects to prevent memory leaks
  src.delete();
  gray.delete();
  tempMat1.delete();
  tempMat2.delete();
  mean.delete();
  stddev.delete();
  lines.delete();
  sobelX.delete();
  sobelY.delete();
  kernel.delete();

  return results;
}
