/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */
import {GoogleGenAI} from '@google/genai';
import React, {useCallback, useEffect, useRef, useState} from 'react';
import {ErrorModal} from './components/ErrorModal';
import {
  ArrowDownTrayIcon,
  ArrowPathIcon,
  ArrowUpTrayIcon,
  SparklesIcon,
  VideoCameraIcon,
} from './components/icons';

const IMAGE_MODEL = 'imagen-4.0-generate-001';
const VIDEO_MODEL = 'veo-2.0-generate-001';

type AspectRatio = '16:9' | '9:16' | '1:1';

const ai = new GoogleGenAI({apiKey: process.env.API_KEY});

const LOADING_MESSAGES = [
  'Warming up the digital canvas...',
  'Choreographing the pixels...',
  'Animating your vision...',
  'This can take a few minutes...',
  'Rendering the final motion...',
  'Almost there...',
];

const DEFAULT_IMAGE_PROMPT =
  'A majestic lion with a flowing mane, cinematic lighting, detailed.';
const DEFAULT_MOTION_PROMPT =
  'The lion roars powerfully, its mane waving in the wind.';
const DEFAULT_ASPECT_RATIO: AspectRatio = '16:9';

function fileToBase64(file: File): Promise<{
  base64: string;
  mimeType: string;
}> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      const result = reader.result as string;
      resolve({base64: result.split(',')[1], mimeType: file.type});
    };
    reader.onerror = reject;
    reader.readAsDataURL(file);
  });
}

/**
 * Main component for the Image to Video app.
 */
export const App: React.FC = () => {
  const [imagePrompt, setImagePrompt] = useState(DEFAULT_IMAGE_PROMPT);
  const [motionPrompt, setMotionPrompt] = useState(DEFAULT_MOTION_PROMPT);
  const [inputImage, setInputImage] = useState<{
    base64: string;
    mimeType: string;
  } | null>(null);
  const [outputVideoUrl, setOutputVideoUrl] = useState<string | null>(null);
  const [aspectRatio, setAspectRatio] =
    useState<AspectRatio>(DEFAULT_ASPECT_RATIO);

  const [isLoading, setIsLoading] = useState(false);
  const [loadingMessage, setLoadingMessage] = useState(LOADING_MESSAGES[0]);
  const [error, setError] = useState<string[] | null>(null);

  const fileInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (!isLoading) return;
    let messageIndex = 0;
    const interval = setInterval(() => {
      messageIndex = (messageIndex + 1) % LOADING_MESSAGES.length;
      setLoadingMessage(LOADING_MESSAGES[messageIndex]);
    }, 4000);
    return () => clearInterval(interval);
  }, [isLoading]);

  const handleReset = useCallback(() => {
    setImagePrompt(DEFAULT_IMAGE_PROMPT);
    setMotionPrompt(DEFAULT_MOTION_PROMPT);
    setInputImage(null);
    setOutputVideoUrl(null);
    setAspectRatio(DEFAULT_ASPECT_RATIO);
    setError(null);
    if (fileInputRef.current) {
      fileInputRef.current.value = '';
    }
  }, []);

  const handleGenerateImage = useCallback(async () => {
    if (!imagePrompt) {
      setError(['Please enter a prompt to generate an image.']);
      return;
    }
    setOutputVideoUrl(null);
    setIsLoading(true);
    setLoadingMessage('Generating your image...');
    setError(null);
    try {
      const response = await ai.models.generateImages({
        model: IMAGE_MODEL,
        prompt: imagePrompt,
        config: {
          numberOfImages: 1,
          outputMimeType: 'image/png',
          aspectRatio: aspectRatio,
        },
      });

      const base64ImageBytes: string =
        response.generatedImages[0].image.imageBytes;
      setInputImage({base64: base64ImageBytes, mimeType: 'image/png'});
    } catch (e: any) {
      console.error(e);
      setError([e.message || 'An unknown error occurred.']);
    } finally {
      setIsLoading(false);
    }
  }, [imagePrompt, aspectRatio]);

  const handleFileChange = useCallback(
    async (event: React.ChangeEvent<HTMLInputElement>) => {
      const file = event.target.files?.[0];
      if (file) {
        setOutputVideoUrl(null);
        setError(null);
        try {
          const {base64, mimeType} = await fileToBase64(file);
          setInputImage({base64, mimeType});
        } catch (e: any) {
          console.error(e);
          setError(['Failed to read the uploaded file.']);
        }
      }
    },
    [],
  );

  const handleGenerateVideo = useCallback(async () => {
    if (!inputImage) {
      setError(['Please generate or upload an image first.']);
      return;
    }
    if (!motionPrompt) {
      setError(['Please enter a motion prompt.']);
      return;
    }

    setIsLoading(true);
    setLoadingMessage(LOADING_MESSAGES[0]);
    setError(null);
    setOutputVideoUrl(null);

    try {
      let operation = await ai.models.generateVideos({
        model: VIDEO_MODEL,
        prompt: motionPrompt,
        image: {
          imageBytes: inputImage.base64,
          mimeType: inputImage.mimeType,
        },
        config: {
          numberOfVideos: 1,
          aspectRatio,
        },
      });

      while (!operation.done) {
        await new Promise((resolve) => setTimeout(resolve, 10000));
        operation = await ai.operations.getVideosOperation({operation});
      }

      if (operation.error) {
        // FIX: Cast operation.error to any to handle potential 'unknown' type of error message
        throw new Error(
          (operation.error as any).message ||
            'Video generation operation failed.',
        );
      }

      if (operation?.response) {
        const videos = operation.response?.generatedVideos;
        if (videos === undefined || videos.length === 0) {
          throw new Error('No videos were generated.');
        }

        const downloadLink = decodeURIComponent(videos[0].video.uri);
        const res = await fetch(`${downloadLink}&key=${process.env.API_KEY}`);
        if (!res.ok) {
          throw new Error(
            `Failed to fetch video: ${res.status} ${res.statusText}`,
          );
        }
        const blob = await res.blob();
        const url = URL.createObjectURL(blob);
        setOutputVideoUrl(url);
      } else {
        throw new Error('Video generation failed to produce a result.');
      }
    } catch (e: any) {
      console.error(e);
      setError([
        e.message || 'An unknown error occurred during video generation.',
      ]);
    } finally {
      setIsLoading(false);
    }
  }, [inputImage, motionPrompt, aspectRatio]);

  const AspectRatioButton = ({value}: {value: AspectRatio}) => (
    <button
      onClick={() => setAspectRatio(value)}
      className={`px-4 py-2 rounded-lg text-sm font-semibold transition-colors ${
        aspectRatio === value
          ? 'bg-purple-600 text-white'
          : 'bg-gray-700 hover:bg-gray-600 text-gray-300'
      }`}>
      {value}
    </button>
  );

  const aspectClass = {
    '16:9': 'aspect-w-16 aspect-h-9',
    '9:16': 'aspect-w-9 aspect-h-16',
    '1:1': 'aspect-w-1 aspect-h-1',
  }[aspectRatio];

  return (
    <div className="min-h-screen bg-gray-900 text-gray-100 font-sans">
      <div className="container mx-auto p-4 md:p-8">
        <header className="text-center mb-8 relative">
          <h1 className="text-4xl md:text-5xl font-bold bg-gradient-to-r from-purple-400 via-pink-500 to-red-500 text-transparent bg-clip-text inline-flex items-center gap-4">
            <VideoCameraIcon className="w-10 h-10 md:w-12 md:h-12" />
            <span>Image to Video AI</span>
          </h1>
          <p className="text-gray-400 mt-2 text-lg">
            Bring your static images to life with generative motion
          </p>
          <button
            onClick={handleReset}
            disabled={isLoading}
            className="absolute top-0 right-0 mt-2 flex items-center gap-2 px-3 py-2 rounded-lg bg-gray-700 hover:bg-gray-600 text-white font-semibold transition-colors text-sm disabled:bg-gray-800 disabled:cursor-not-allowed"
            aria-label="Reset to default">
            <ArrowPathIcon className="w-5 h-5" />
            <span>Reset</span>
          </button>
        </header>

        <main className="grid grid-cols-1 lg:grid-cols-2 gap-8">
          {/* Input Panel */}
          <div className="bg-gray-800 p-6 rounded-lg shadow-lg flex flex-col gap-6">
            <div>
              <h2 className="text-xl font-bold mb-3 text-white">
                1. Provide an Image
              </h2>
              <div className="flex flex-col gap-4">
                <textarea
                  rows={3}
                  className="w-full bg-gray-900 border border-gray-700 rounded-lg p-3 text-gray-200 focus:ring-2 focus:ring-purple-500"
                  value={imagePrompt}
                  onChange={(e) => setImagePrompt(e.target.value)}
                  placeholder="Describe the image you want to create..."
                />
                <button
                  onClick={handleGenerateImage}
                  disabled={isLoading}
                  className="w-full flex items-center justify-center gap-2 px-6 py-3 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white font-semibold transition-colors disabled:bg-indigo-900 disabled:cursor-not-allowed">
                  <SparklesIcon className="w-5 h-5" />
                  Generate Image
                </button>
                <div className="flex items-center gap-4">
                  <hr className="flex-grow border-gray-600" />
                  <span className="text-gray-500">OR</span>
                  <hr className="flex-grow border-gray-600" />
                </div>
                <input
                  type="file"
                  ref={fileInputRef}
                  onChange={handleFileChange}
                  className="hidden"
                  accept="image/png, image/jpeg"
                />
                <button
                  onClick={() => fileInputRef.current?.click()}
                  disabled={isLoading}
                  className="w-full flex items-center justify-center gap-2 px-6 py-3 rounded-lg bg-gray-600 hover:bg-gray-700 text-white font-semibold transition-colors disabled:bg-gray-800 disabled:cursor-not-allowed">
                  <ArrowUpTrayIcon className="w-5 h-5" />
                  Upload Image
                </button>
              </div>
            </div>

            <div>
              <h2 className="text-xl font-bold mb-3 text-white">
                2. Describe the Motion
              </h2>
              <textarea
                rows={4}
                className="w-full bg-gray-900 border border-gray-700 rounded-lg p-3 text-gray-200 focus:ring-2 focus:ring-purple-500"
                value={motionPrompt}
                onChange={(e) => setMotionPrompt(e.target.value)}
                placeholder="e.g., A gentle breeze rustles the leaves, the sun sets slowly..."
              />
            </div>

            <div>
              <h2 className="text-xl font-bold mb-3 text-white">
                3. Choose Aspect Ratio
              </h2>
              <div className="flex justify-center gap-4">
                <AspectRatioButton value="16:9" />
                <AspectRatioButton value="9:16" />
                <AspectRatioButton value="1:1" />
              </div>
            </div>

            <button
              onClick={handleGenerateVideo}
              disabled={isLoading || !inputImage}
              className="w-full flex items-center justify-center gap-2 px-6 py-4 rounded-lg bg-purple-600 hover:bg-purple-700 text-white font-bold text-lg transition-colors disabled:bg-purple-900 disabled:cursor-not-allowed mt-4">
              <VideoCameraIcon className="w-6 h-6" />
              Generate Video
            </button>
          </div>

          {/* Output Panel */}
          <div className="bg-gray-800 p-6 rounded-lg shadow-lg flex items-center justify-center">
            <div className={`w-full max-w-full ${aspectClass}`}>
              {!inputImage && !outputVideoUrl && (
                <div className="w-full h-full flex flex-col items-center justify-center bg-gray-900 rounded-md text-gray-500">
                  <p>Your generated media will appear here</p>
                </div>
              )}
              {inputImage && !outputVideoUrl && (
                <img
                  src={`data:${inputImage.mimeType};base64,${inputImage.base64}`}
                  alt="Generated or uploaded input"
                  className="w-full h-full object-contain rounded-md"
                />
              )}
              {outputVideoUrl && (
                <div className="w-full h-full">
                  <video
                    src={outputVideoUrl}
                    controls
                    autoPlay
                    loop
                    className="w-full h-full object-contain rounded-md"
                  />
                  <a
                    href={outputVideoUrl}
                    download="generated-video.mp4"
                    className="absolute bottom-4 right-4 flex items-center gap-2 bg-purple-600 hover:bg-purple-700 text-white font-bold py-2 px-4 rounded-lg transition-colors text-sm"
                    aria-label="Download video">
                    <ArrowDownTrayIcon className="w-5 h-5" />
                    <span>Download</span>
                  </a>
                </div>
              )}
            </div>
          </div>
        </main>
      </div>

      {isLoading && (
        <div
          className="fixed inset-0 bg-gray-900/90 flex flex-col items-center justify-center z-50 animate-fade-in"
          aria-live="polite"
          aria-busy="true">
          <div className="w-16 h-16 border-4 border-dashed rounded-full animate-spin border-purple-500"></div>
          <h2 className="text-2xl font-bold text-white mt-8">{loadingMessage}</h2>
          <p className="text-gray-400 mt-2">Please keep this window open.</p>
        </div>
      )}

      {error && (
        <ErrorModal
          message={error}
          onClose={() => setError(null)}
          onSelectKey={async () => await window.aistudio?.openSelectKey()}
        />
      )}
    </div>
  );
};