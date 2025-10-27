# OpenCV Worker Singleton Implementation

## Overview

The OpenCV Worker now uses a **Singleton Pattern** to ensure only one worker instance is created and shared across all components in the application.

## Architecture

### Files

1. **`opencvWorkerSingleton.ts`** - Core singleton class that manages the worker instance
2. **`useOpenCVWorker.ts`** - React hook that interfaces with the singleton
3. **`workerTypes.ts`** - TypeScript type definitions

## Key Features

### 1. **Single Worker Instance**

- Only one Web Worker is created regardless of how many components use it
- Reduces memory overhead and initialization time
- More efficient resource usage

### 2. **Reference Counting**

- Tracks how many components are using the worker
- Worker is only terminated when no components need it anymore
- Automatic cleanup prevents memory leaks

### 3. **Concurrent Request Handling**

- Multiple components can send analysis requests simultaneously
- Each request gets a unique ID for proper callback routing
- Processing state is tracked per component

### 4. **Lifecycle Management**

```typescript
Component A mounts → Worker created (refCount: 1)
Component B mounts → Worker reused (refCount: 2)
Component A unmounts → Worker persists (refCount: 1)
Component B unmounts → Worker terminated (refCount: 0)
```

## Usage

### Basic Usage (Unchanged API)

The hook API remains the same, so no changes needed in existing code:

```tsx
import { useOpenCVWorker } from "@/utils/useOpenCVWorker";

function ImageAnalyzer() {
  const { isReady, isProcessing, analyzeImage } = useOpenCVWorker();

  const handleAnalyze = (imgElement: HTMLImageElement) => {
    analyzeImage(imgElement, (result, error) => {
      if (error) {
        console.error(error);
      } else {
        console.log(result);
      }
    });
  };

  return (
    <div>
      <p>Worker Ready: {isReady ? "Yes" : "No"}</p>
      <p>Processing: {isProcessing ? "Yes" : "No"}</p>
    </div>
  );
}
```

### Multiple Components Example

```tsx
// Component A
function ComponentA() {
  const { analyzeImage } = useOpenCVWorker(); // Uses singleton
  // ...
}

// Component B
function ComponentB() {
  const { analyzeImage } = useOpenCVWorker(); // Reuses same worker!
  // ...
}
```

## Benefits

### Before (Multiple Worker Instances)

```
Component A → Worker Instance 1 (3.5 MB)
Component B → Worker Instance 2 (3.5 MB)
Component C → Worker Instance 3 (3.5 MB)
Total: 10.5 MB memory
```

### After (Singleton Pattern)

```
Component A → ]
Component B → ] → Single Worker Instance (3.5 MB)
Component C → ]
Total: 3.5 MB memory
```

## Technical Details

### Singleton Class Methods

```typescript
class OpenCVWorkerSingleton {
  // Get singleton instance
  static getInstance(): OpenCVWorkerSingleton;

  // Initialize worker (increments ref count)
  async initialize(onReadyChange: (ready: boolean) => void): Promise<void>;

  // Release worker (decrements ref count, terminates if 0)
  release(): void;

  // Analyze image
  analyzeImage(
    imageElement: HTMLImageElement,
    callback: (result: ImageAnalysisResult | null, error?: string) => void
  ): void;

  // Check status
  getIsReady(): boolean;
  getIsProcessing(): boolean;
}
```

### Message Flow

```
Component → useOpenCVWorker → Singleton → Web Worker → OpenCV.js
                                   ↓
                        (Request ID tracking)
                                   ↓
Component ← useOpenCVWorker ← Singleton ← Web Worker ← OpenCV.js
```

## Migration Notes

✅ **No Breaking Changes** - The public API of `useOpenCVWorker()` remains identical

✅ **Drop-in Replacement** - Existing components work without modification

✅ **Performance Improvement** - Automatic with zero code changes

## Testing

To verify singleton behavior, you can:

1. Open browser DevTools Console
2. Mount multiple components that use `useOpenCVWorker`
3. Look for log messages:
   - `"📊 Worker reference count: X"` - Shows ref counting
   - `"🚀 Initializing OpenCV Worker Singleton..."` - Only appears once
   - `"🧹 Cleaning up OpenCV Worker Singleton..."` - Only when all unmount

## Future Enhancements

Potential improvements:

- [ ] Request queuing with priority levels
- [ ] Worker pool for parallel processing
- [ ] Progress callbacks for long-running operations
- [ ] Abort/cancel functionality for in-flight requests
- [ ] Worker health monitoring and auto-restart
