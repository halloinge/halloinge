import { logger } from '@internetderdinge/api';
import FormData from 'form-data';
import axios from 'axios';
import type { AxiosResponse } from 'axios';

export interface AnalyseVideoYoloOptions {
  images: string[];
}

export interface YoloDetectionResult {
  imageIndex: number;
  error?: string;
  [key: string]: any;
}

export interface AnalyseVideoYoloResponse {
  analysis: YoloDetectionResult[];
}

export const analyseVideoYolo = async ({ images }: AnalyseVideoYoloOptions): Promise<AnalyseVideoYoloResponse> => {
  const baseUrl = process.env.YOLO_URL?.replace(/\/+$/, '') || 'http://localhost:8000';
  const results: YoloDetectionResult[] = [];

  for (const [i, img] of images.entries()) {
    const [, base64Data] = img.split(',');
    const buffer = Buffer.from(base64Data, 'base64');

    const form = new FormData();
    form.append('file', buffer, {
      filename: `frame-${i}.jpg`,
      contentType: 'image/jpeg',
    });

    try {
      const response: AxiosResponse<any> = await axios.post(`${baseUrl}/yolo/detect`, form, {
        headers: form.getHeaders(),
      });
      results.push({ imageIndex: i, ...response.data });
    } catch {
      logger.error('YOLO detection failed');
      results.push({
        imageIndex: i,
        error: 'YOLO detection failed',
      });
    }
  }

  return { analysis: results };
};
